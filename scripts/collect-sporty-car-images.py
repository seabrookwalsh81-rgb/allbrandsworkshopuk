#!/usr/bin/env python3
"""Collect sporty / tuned car photos from Wikimedia Commons for every model in vehicles.js.

Plan step (--plan):
  Crawls the Commons tuning category tree (Category:Automobile tuning by brand, the per-model
  "(tuning)" categories and Category:Tuned automobiles), matches each file title to a make and
  model in vehicles.js, fetches the licence metadata, and picks the best exterior front/side
  photo for each model (plus fallback photos). It writes scripts/sporty-car-targets.json.

Fetch step (--fetch):
  Downloads each photo, removes the background with rembg (u2net), keeps the largest object,
  turns the car to face left, and saves the same 400x250 transparent card as the other site
  photos. Good cut-outs are uploaded to the public vehicle-images Storage bucket and written
  to data/vehicle-images.json as the model card. If a photo gives a bad cut-out, the next
  fallback photo for that model is tried.

Only free licences are used (CC0, public domain, CC BY, CC BY-SA).

Run with the image virtualenv (rembg, onnxruntime, numpy, Pillow):
  /tmp/pyenv/bin/python scripts/collect-sporty-car-images.py --plan
  /tmp/pyenv/bin/python scripts/collect-sporty-car-images.py --fetch [--workers 3] [--no-upload]
"""
import collections, hashlib, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
IMG_DIR = os.path.join(DATA, 'images')
MANIFEST = os.path.join(DATA, 'vehicle-images.json')
TARGETS_PATH = os.path.join(ROOT, 'scripts', 'sporty-car-targets.json')
CRAWL_STATE = os.environ.get('SPORTY_CRAWL_STATE', '/tmp/sporty-crawl-cache.json')
INFO_CACHE = os.environ.get('SPORTY_INFO_CACHE', '/tmp/sporty-info-cache.json')
IMG_CACHE = os.environ.get('SPORTY_IMG_CACHE', '/tmp/sporty-img-cache')
BUCKET = 'vehicle-images'
SUPABASE = 'https://mgluitlhxwygauyseqeb.supabase.co'
KEY = re.sub(r'\s+', '', os.environ.get('SUPABASE_SERVICE_ROLE_KEY', ''))
UA = {'User-Agent': 'AllBrandsWorkshopUK/1.0 (https://allbrandsworkshopuk.elegant-drip.workers.dev; vehicle photo research)'}
OUT_W, OUT_H, PAD = 400, 250, 16
VIA = 'Wikimedia Commons tuned/modified photo'

ROOTS = ['Category:Automobile tuning by brand', 'Category:Tuned automobiles']
SKIP_CATS = {
    'Category:Automobile conversions', 'Category:Automobiles in The Fast and the Furious series',
    'Category:Donk cars', 'Category:Maxituning 2005',
}
CAT_WORDS = ('Tuned automobiles', 'Tuned sedans', 'Tuned hatchbacks', 'Tuned Pickup trucks', 'Tuned Lada automobiles')
BAD_WORDS = re.compile(
    r'(?<![a-z])(rear|rearview|backview|back|seite|seitenansicht|heck|interior|innen|innenraum|innenansicht|'
    r'engine|enginebay|motor|motorraum|wheel|wheels|rim|rims|tyre|tyres|tire|tires|seat|seats|dashboard|badge|'
    r'logo|emblem|exhaust|auspuff|detail|closeup|close-up|cockpit|steering|lenkrad|boot|trunk|kofferraum|tail|'
    r'taillight|taillights|headlight|headlights|frontscheinwerfer|door|handle|window|vent|grille|grill|mirror|'
    r'sitz|tacho|speedo|heckansicht|heckklappe|heckseite|rueck|armaturen|felge|reifen|kennzeichen|'
    r'nummernschild|screenshot|diagram|drawing|blueprint|patent)(?![a-z])', re.I)
GOOD_EXT = ('.jpg', '.jpeg', '.png', '.webp')
GOOD_LICENCE = re.compile(r'CC0|Public domain|CC BY', re.I)
MAKE_ALIAS = {'vw': 'Volkswagen', 'vwv': 'Volkswagen', 'mercedes': 'Mercedes-Benz', 'merc': 'Mercedes-Benz',
              'alfa': 'Alfa Romeo', 'landrover': 'Land Rover', 'rangerover': 'Land Rover', 'chevy': 'Chevrolet',
              'skoda': 'Skoda'}


def alnum(s):
    s = unicodedata.normalize('NFKD', str(s or ''))
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r'[^a-z0-9]+', '', s)


def slug(s):
    s = unicodedata.normalize('NFKD', str(s or ''))
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r'^-+|-+$', '', re.sub(r'[^a-z0-9]+', '-', s))


def strip_html(v):
    v = re.sub(r'<[^>]*>', ' ', str(v or ''))
    for a, b in (('&amp;', '&'), ('&#0*39;', "'"), ('&quot;', '"'), ('&nbsp;', ' ')):
        v = v.replace(a, b)
    return re.sub(r'\s+', ' ', v).strip()


def load_vehicle_models():
    s = open(os.path.join(ROOT, 'vehicles.js'), encoding='utf-8').read()
    data = json.loads(s[s.find('{'):s.rfind('}') + 1])
    return {mk: list(models.keys()) for mk, models in data.items()}, data


# ---------- Commons API ----------
def api(params):
    u = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(params)
    for i in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=45) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(20 + 10 * i)
                continue
            raise
        except Exception:
            time.sleep(4 + 2 * i)
    raise RuntimeError('Commons API failed')


def cat_members(title):
    out, cont = [], {}
    while True:
        p = {'action': 'query', 'format': 'json', 'list': 'categorymembers', 'cmtitle': title,
             'cmlimit': '500', 'cmtype': 'file|subcat'}
        p.update(cont)
        d = api(p)
        out += [(x['title'], x['ns']) for x in d.get('query', {}).get('categorymembers', [])]
        if 'continue' in d:
            cont = d['continue']
            time.sleep(1.0)
        else:
            break
    return out


def crawl_commons():
    """Breadth-first crawl of the tuning category tree; the state is saved so a rerun resumes."""
    if os.path.exists(CRAWL_STATE):
        st = json.load(open(CRAWL_STATE))
        seen, files = set(st['seen']), st['files']
        queue = [tuple(q) for q in st['queue']]
    else:
        seen, files = set(), {}
        queue = [(r, 0) for r in ROOTS]
    max_depth = 3
    while queue:
        cat, depth = queue.pop(0)
        if cat in seen or cat in SKIP_CATS:
            continue
        seen.add(cat)
        try:
            mem = cat_members(cat)
        except Exception as e:
            print('category failed:', cat, e, flush=True)
            continue
        for t, ns in mem:
            if ns == 6:
                files.setdefault(t, [])
                if cat not in files[t]:
                    files[t].append(cat)
            elif ns == 14 and depth < max_depth:
                queue.append((t, depth + 1))
        if len(seen) % 15 == 0:
            save_json(CRAWL_STATE, {'seen': sorted(seen), 'files': files, 'queue': queue})
            print('crawl:', len(seen), 'categories,', len(queue), 'in queue,', len(files), 'files', flush=True)
        time.sleep(1.05)
    save_json(CRAWL_STATE, {'seen': sorted(seen), 'files': files, 'queue': []})
    print('crawl done:', len(seen), 'categories,', len(files), 'files', flush=True)
    return files


def save_json(path, obj):
    tmp = path + '.tmp'
    json.dump(obj, open(tmp, 'w'), indent=1)
    os.replace(tmp, path)


# ---------- title -> make + model matching ----------
def make_finders(vehicle_models):
    makes = sorted(vehicle_models, key=len, reverse=True)
    exact = {alnum(m): m for m in makes}

    def find_make(text):
        for m in makes:
            if re.search(r'(?<![a-z])' + re.escape(m) + r'(?![a-z])', text, re.I):
                return m
        first = re.split(r'[\s(]+', text.strip())[0]
        a = alnum(first)
        if a in MAKE_ALIAS and MAKE_ALIAS[a] in vehicle_models:
            return MAKE_ALIAS[a]
        return exact.get(a)
    return find_make


def model_aliases(key):
    out = []
    for p in [key] + re.split(r'\s*/\s*|\s+and\s+', key):
        a = alnum(p)
        if len(a) >= 2 and a not in out:
            out.append(a)
    return out


def match_model(aliases, title):
    tl, ta = title.lower(), alnum(re.sub(r'^File:', '', title))
    best, best_sc = None, 0
    for key, als in aliases.items():
        for a in als:
            if len(a) <= 4:
                # Short names (GT, M3, 911 R, GT-R) must match whole words, so "GT" does not
                # match "GTR" and "911 R" does not match "911 Racecar".
                pat = r'(?<![a-z0-9])' + r'[^a-z0-9]*'.join(map(re.escape, a)) + r'(?![a-z0-9])'
                if not re.search(pat, tl):
                    continue
                sc = len(a) + (3 if len(a) > 2 else 1)
            elif a in ta:
                sc = len(a)
            else:
                continue
            if a == alnum(key):
                sc += 4
            if sc > best_sc:
                best, best_sc = key, sc
    return best, best_sc


def build_candidates(files, vehicle_models):
    find_make = make_finders(vehicle_models)
    aliases = {mk: {k: model_aliases(k) for k in vehicle_models[mk]} for mk in vehicle_models}
    mapped = {}
    for title, cats in files.items():
        if not title.lower().endswith(GOOD_EXT) or BAD_WORDS.search(title):
            continue
        picks = []
        for c in cats:
            cn = c[9:]
            if 'automobile tuning' in cn.lower():
                mk = find_make(cn)
                if mk:
                    picks.append((mk, 3))
            elif re.search(r'\((tuning|modified)\)$|\btuning$', cn, re.I):
                mk = find_make(cn)
                if mk:
                    picks.append((mk, 2))
            elif cn in CAT_WORDS or cn.startswith('Tuned automobiles in '):
                mk = find_make(title.replace('Tuned ', '', 1))
                if mk:
                    picks.append((mk, 1))
        if not picks:
            continue
        picks.sort(key=lambda x: -x[1])
        mk, w = picks[0]
        model, ms = match_model(aliases[mk], title)
        if not model:
            continue
        score = w * 10 + min(ms, 20) + (3 if re.search(r'(?<![a-z])front(?![a-z])', title, re.I) else 0)
        score += 1 if 'tuned' in title.lower() else 0
        score -= min(len(title), 80) / 80.0
        prev = mapped.get(title)
        if not prev or score > prev['score']:
            mapped[title] = {'title': title, 'make': mk, 'model': model, 'score': round(score, 2)}
    by_model = collections.defaultdict(list)
    for t in mapped.values():
        by_model[(t['make'], t['model'])].append(t)
    for k in by_model:
        by_model[k].sort(key=lambda x: -x['score'])
    return by_model


def fetch_image_info(titles, cache):
    need = [t for t in titles if t not in cache]
    print('image info: need', len(need), 'of', len(titles), flush=True)
    for i in range(0, len(need), 50):
        batch = need[i:i + 50]
        d = api({'action': 'query', 'format': 'json', 'titles': '|'.join(batch), 'prop': 'imageinfo',
                 'iiprop': 'url|extmetadata|size|mime', 'iiurlwidth': '1200'})
        for pg in d.get('query', {}).get('pages', {}).values():
            t = pg.get('title', '')
            ii = (pg.get('imageinfo') or [None])[0]
            if not ii:
                cache[t] = {'missing': True}
                continue
            em = ii.get('extmetadata', {})
            artist = strip_html(em.get('Artist', {}).get('value', ''))
            cache[t] = {
                'license': strip_html(em.get('LicenseShortName', {}).get('value', '')),
                'artist': artist[:110], 'url': ii.get('url'), 'thumb': ii.get('thumburl') or ii.get('url'),
                'desc': ii.get('descriptionurl', ''), 'w': ii.get('width'), 'h': ii.get('height'),
                'mime': ii.get('mime', ''),
            }
        if (i // 50) % 5 == 0:
            save_json(INFO_CACHE, cache)
            print('image info:', i + len(batch), '/', len(need), flush=True)
        time.sleep(1.3)
    save_json(INFO_CACHE, cache)


def usable(info):
    if not info or info.get('missing') or not info.get('thumb') or not info.get('url'):
        return None
    if not GOOD_LICENCE.search(info.get('license', '')):
        return None
    if info.get('mime') not in ('image/jpeg', 'image/png', 'image/webp'):
        return None
    w, h = info.get('w') or 0, info.get('h') or 0
    if w < 900 or h < 500 or not (1.15 <= w / h <= 2.7):
        return None
    return info


def plan(vehicle_models, vehicle_data):
    """Crawl, match and write scripts/sporty-car-targets.json."""
    os.makedirs(IMG_CACHE, exist_ok=True)
    files = crawl_commons()
    by_model = build_candidates(files, vehicle_models)
    print('matched titles:', sum(len(v) for v in by_model.values()), 'models:', len(by_model), flush=True)
    top = {t['title'] for v in by_model.values() for t in v[:5]}
    cache = json.load(open(INFO_CACHE)) if os.path.exists(INFO_CACHE) else {}
    fetch_image_info(top, cache)
    manifest = json.load(open(MANIFEST))
    existing_tuned = {k for k, v in manifest.get('models', {}).items() if v.get('via') == VIA}
    targets = []
    for (mk, model), cands in sorted(by_model.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        mkey = alnum(mk) + '|' + alnum(model)
        if mkey in existing_tuned:
            continue
        good = [c for c in cands if usable(cache.get(c['title']))]
        if not good:
            continue
        ys = (vehicle_data.get(mk, {}).get(model) or {}).get('ys') or 0
        year = ys if 1900 <= ys <= 2027 else 0
        path = f'cars/{slug(mk)}/{slug(model)}/tuned-{year or "auto"}.png'
        for rank, c in enumerate(good[:3]):
            info = cache[c['title']]
            lic = info.get('license', '')
            artist = clean_artist(info.get('artist')) or 'Wikimedia Commons'
            targets.append({
                'make': mk, 'model': model, 'src': c['title'], 'path': path, 'year': year,
                'credit': f'{artist} · {lic}' if lic else artist, 'license': lic,
                'creditUrl': info.get('desc', ''), 'thumb': info.get('thumb'), 'url': info.get('url'), 'rank': rank,
                'via': VIA,
            })
    save_json(TARGETS_PATH, targets)
    models = len({(t['make'], t['model']) for t in targets})
    print('targets written:', len(targets), 'photos for', models, 'models ->', TARGETS_PATH, flush=True)
    return targets


VIA_MODEL = 'Wikimedia Commons sporty model photo'


def find_model_category(mk, model):
    """Best Commons category for one model, for example Category:Volkswagen Golf R."""
    d = api({'action': 'query', 'format': 'json', 'list': 'search', 'srnamespace': 14,
             'srsearch': f'{mk} {model}', 'srlimit': 10})
    ma, mo = alnum(mk), alnum(model)
    als = model_aliases(model)
    best, best_sc = None, 0
    for hit in d.get('query', {}).get('search', []) or []:
        t = hit.get('title', '')
        name = t[9:]
        base = re.sub(r'\s*\([^)]*\)', '', name).strip()
        na = alnum(base)
        if ma not in na or not any(a in na for a in als):
            continue
        if na == ma + mo or any(na == ma + a for a in als):
            sc = 6
        elif na.startswith(ma):
            sc = 4
        else:
            sc = 2
        sc += 1 if name.lower().startswith(mk.lower()) else 0
        if sc > best_sc:
            best, best_sc = t, sc
    return best


def category_files(cat, cap=120):
    """Files directly in a category, plus files of its subcategories when few are direct."""
    mem = cat_members(cat)
    files = [t for t, ns in mem if ns == 6]
    subcats = [t for t, ns in mem if ns == 14]
    if len(files) < 12:
        for sc in subcats[:4]:
            if len(files) >= cap:
                break
            time.sleep(1.0)
            files += [t for t, ns in cat_members(sc) if ns == 6]
    return files[:cap]


def plan_categories(pairs, vehicle_models, vehicle_data, force=False, out_name='sporty-car-model-targets.json'):
    """Fill sporty models that have no photo yet from their own Commons model category."""
    manifest = json.load(open(MANIFEST))
    existing = set(manifest.get('models', {}))
    cache = json.load(open(INFO_CACHE)) if os.path.exists(INFO_CACHE) else {}
    picks = []
    for mk, model in pairs:
        if not force and (alnum(mk) + '|' + alnum(model)) in existing:
            continue
        cat = find_model_category(mk, model)
        time.sleep(1.0)
        if not cat:
            print('no category:', mk, model, flush=True)
            continue
        files = category_files(cat)
        ma, mo = alnum(mk), alnum(model)
        als = model_aliases(model)
        good = []
        for t in files:
            tl = t.lower()
            if not tl.endswith(GOOD_EXT) or BAD_WORDS.search(t):
                continue
            tn = alnum(t)
            # The category already fixes the model, so a title without the model name is still fine.
            if ma not in tn:
                continue
            sc = 0
            if re.search(r'(?<![a-z])front(?![a-z])', t, re.I):
                sc += 3
            if re.search(r'(?<![a-z])(side|seite|coupé|coupe)[^a-z]', t, re.I):
                sc += 1
            if re.search(r'concept|prototype|hommage|procar|camouflage|police|taxi|crash|damaged|interior', t, re.I):
                sc -= 4
            if re.search(r'cup|rsr|gt4|gt3 r|race|dtm|tcr', t, re.I):
                sc -= 1
            sc -= min(len(t), 90) / 90.0
            good.append((sc, t))
        good.sort(key=lambda x: -x[0])
        if good:
            picks.append(((mk, model), [t for sc, t in good[:12]]))
        else:
            print('no usable file:', mk, model, cat, flush=True)
        print('category:', mk, model, '->', cat[9:], len(files), 'files', len(good), 'usable', flush=True)
    need = {t for _, ts in picks for t in ts if t not in cache}
    fetch_image_info(need, cache)
    targets = []
    for (mk, model), ts in picks:
        ys = (vehicle_data.get(mk, {}).get(model) or {}).get('ys') or 0
        year = ys if 1900 <= ys <= 2027 else 0
        path = f'cars/{slug(mk)}/{slug(model)}/sport-{year or "auto"}.png'
        usable_ts = [t for t in ts if usable(cache.get(t))]
        for rank, t in enumerate(usable_ts[:3]):
            info = cache[t]
            lic = info.get('license', '')
            artist = clean_artist(info.get('artist')) or 'Wikimedia Commons'
            targets.append({
                'make': mk, 'model': model, 'src': t, 'path': path, 'year': year,
                'credit': f'{artist} · {lic}' if lic else artist, 'license': lic,
                'creditUrl': info.get('desc', ''), 'thumb': info.get('thumb'), 'url': info.get('url'),
                'rank': rank, 'via': VIA_MODEL,
            })
    out = os.path.join(ROOT, 'scripts', out_name) if not os.path.isabs(out_name) else out_name
    save_json(out, targets)
    print('model targets written:', len(targets), 'photos for', len({(t['make'], t['model']) for t in targets}),
          'models ->', out, flush=True)
    return targets


def clean_artist(v):
    s = strip_html(v or '')
    i = s.rfind('<')
    if i != -1:
        s = s[:i]
    return s[:90].strip(' ,;')


# ---------- image processing (same card format as fetch-modified-car-images.py) ----------
def http_get(url, tries=4):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(2.5 * (i + 1))
    raise last


def largest_component(alpha):
    import numpy as np
    from collections import deque
    mask = (alpha >= 16).astype(np.uint8)
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best, best_size = None, 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not seen[y, x]:
                q = deque([(y, x)])
                seen[y, x] = True
                comp = []
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            q.append((ny, nx))
                if len(comp) > best_size:
                    best_size, best = len(comp), comp
    keep = np.zeros_like(mask, dtype=np.uint8)
    if best:
        for y, x in best:
            keep[y, x] = 1
    return keep


def looks_right_facing(rgba):
    import numpy as np
    a = rgba[:, :, 3]
    h, w = a.shape
    cols = max(8, min(96, w))
    step = w / cols
    heights = []
    for ci in range(cols):
        x0, x1 = int(ci * step), max(int((ci + 1) * step), int(ci * step) + 1)
        ys = np.where((a[:, x0:x1] > 48).any(axis=1))[0]
        heights.append(int(ys.max() - ys.min() + 1) if len(ys) else 0)
    span = len(heights)
    if not any(heights):
        return False
    def avg(a0, b0):
        seg = heights[int(span * a0):max(int(span * b0), int(span * a0) + 1)]
        return sum(seg) / len(seg) if seg else 0
    return (avg(0.08, 0.30) - avg(0.70, 0.92)) > max(heights) * 0.05


def process_cutout(src_path, out_path):
    import numpy as np
    from PIL import Image, ImageFilter
    from rembg import remove, new_session
    global SESSION
    try:
        SESSION
    except NameError:
        SESSION = new_session('u2net')
    im = Image.open(src_path).convert('RGB')
    iw, ih = im.size
    if max(im.size) > 1600:
        im.thumbnail((1600, 1600), Image.LANCZOS)
    cut = remove(im, session=SESSION).convert('RGBA')
    alpha = np.array(cut.getchannel('A'))
    keep = largest_component(alpha)
    keep_soft = np.array(Image.fromarray(keep * 255).filter(ImageFilter.MaxFilter(3)))
    alpha2 = np.where(keep_soft > 0, alpha, 0).astype(np.uint8)
    ys, xs = np.where(alpha2 > 8)
    if not len(ys):
        raise RuntimeError('empty cut-out')
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    bw, bh = int(x1 - x0), int(y1 - y0)
    aspect = bw / max(bh, 1)
    fill = float((alpha2[y0:y1, x0:x1] > 8).mean())
    if bw < iw * 0.32 or bh < ih * 0.16:
        raise RuntimeError(f'cut-out too small ({bw}x{bh} of {iw}x{ih})')
    if aspect < 1.05 or aspect > 3.8:
        raise RuntimeError(f'cut-out shape not car-like (aspect {aspect:.2f})')
    if fill < 0.18:
        raise RuntimeError(f'cut-out too sparse (fill {fill:.2f})')
    rgba = np.dstack([np.array(cut.convert('RGB')), alpha2])[y0:y1, x0:x1]
    flipped = looks_right_facing(rgba)
    if flipped:
        rgba = rgba[:, ::-1, :]
    inner_w, inner_h = OUT_W - 2 * PAD, OUT_H - 2 * PAD
    scale = min(inner_w / rgba.shape[1], inner_h / rgba.shape[0])
    nw, nh = max(1, round(rgba.shape[1] * scale)), max(1, round(rgba.shape[0] * scale))
    arr = rgba.astype(np.float32)
    a = arr[:, :, 3:4] / 255.0
    pre = np.concatenate([arr[:, :, :3] * a, arr[:, :, 3:4]], axis=2)
    chans = [np.array(Image.fromarray(pre[:, :, i].astype(np.uint8), 'L').resize((nw, nh), Image.LANCZOS)).astype(np.float32)
             for i in range(4)]
    na = (chans[3] / 255.0)[:, :, None]
    rgb = np.where(na > 0.001, np.stack(chans[0:3], axis=2) / np.maximum(na, 0.001), 0)
    out = np.dstack([np.clip(rgb, 0, 255), chans[3]]).astype(np.uint8)
    canvas = Image.new('RGBA', (OUT_W, OUT_H), (0, 0, 0, 0))
    canvas.alpha_composite(Image.fromarray(out, 'RGBA'), ((OUT_W - nw) // 2, (OUT_H - nh) // 2))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.save(out_path, optimize=True)
    return {'flipped': bool(flipped), 'w': nw, 'h': nh, 'bytes': os.path.getsize(out_path)}


def upload(path_rel, file_path):
    url = f'{SUPABASE}/storage/v1/object/{BUCKET}/' + '/'.join(urllib.parse.quote(p) for p in path_rel.split('/'))
    body = open(file_path, 'rb').read()
    req = urllib.request.Request(url, data=body, method='POST', headers={
        'Authorization': f'Bearer {KEY}', 'apikey': KEY, 'Content-Type': 'image/png',
        'x-upsert': 'true', 'Cache-Control': 'public, max-age=86400'})
    for i in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status
        except Exception:
            if i == 3:
                raise
            time.sleep(2 * (i + 1))


def process_model(group):
    """Worker: try the candidate photos for one model until one gives a good cut-out."""
    make, model, cands, no_upload = group
    os.makedirs(IMG_CACHE, exist_ok=True)
    tried = []
    for c in cands:
        title = c['src']
        try:
            thumb = c['thumb']
            key = hashlib.sha1((title + '|' + thumb).encode()).hexdigest()[:16]
            src_path = os.path.join(IMG_CACHE, key + '.img')
            if not os.path.exists(src_path):
                open(src_path, 'wb').write(http_get(thumb))
                time.sleep(0.5)
            out_path = os.path.join(IMG_DIR, c['path'])
            res = process_cutout(src_path, out_path)
            status = None
            if KEY and not no_upload:
                try:
                    status = upload(c['path'], out_path)
                except Exception as e:
                    status = 'upload failed: ' + str(e)
            return {'ok': True, 'make': make, 'model': model, 'target': c, 'result': res, 'upload': status, 'tried': tried}
        except Exception as e:
            tried.append({'src': title, 'error': str(e)})
    return {'ok': False, 'make': make, 'model': model, 'tried': tried}


def fetch(targets, vehicle_data, workers, no_upload):
    manifest = json.load(open(MANIFEST))
    manifest.setdefault('models', {})
    groups = collections.OrderedDict()
    for t in targets:
        groups.setdefault((t['make'], t['model']), []).append(t)
    work = [(mk, mo, cands, no_upload) for (mk, mo), cands in groups.items()]
    print('fetching', len(work), 'models,', len(targets), 'candidate photos,', workers, 'workers', flush=True)
    results = []
    if workers > 1:
        import multiprocessing as mp
        pool = mp.Pool(workers)
        for i, r in enumerate(pool.imap_unordered(process_model, work, chunksize=1)):
            results.append(r)
            if (i + 1) % 20 == 0:
                print('done', i + 1, '/', len(work), 'ok', sum(1 for x in results if x['ok']), flush=True)
        pool.close()
        pool.join()
    else:
        for i, w in enumerate(work):
            results.append(process_model(w))
            if (i + 1) % 20 == 0:
                print('done', i + 1, '/', len(work), flush=True)
    old_files = []
    for r in results:
        if not r['ok']:
            continue
        t = r['target']
        mkey = alnum(t['make']) + '|' + alnum(t['model'])
        prev = manifest['models'].get(mkey)
        if prev and prev.get('image') and prev.get('image') != t['path'] and prev.get('via') != VIA:
            old_files.append(prev['image'])
        manifest['models'][mkey] = {
            'image': t['path'], 'make': t['make'], 'model': t['model'], 'latestFrom': int(t.get('year') or 0),
            'credit': t['credit'], 'license': t['license'], 'creditUrl': t['creditUrl'],
            'sourceTitle': t['src'], 'via': t.get('via', VIA),
        }
    used = {v.get('image') for v in list(manifest['models'].values()) + list(manifest.get('generations', {}).values())}
    removed = 0
    for rel in old_files:
        p = os.path.join(IMG_DIR, rel)
        if rel not in used and os.path.isfile(p):
            os.remove(p)
            removed += 1
    manifest['generated'] = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    save_json(MANIFEST, manifest)
    report = {'ok': sum(1 for r in results if r['ok']), 'failed': [r for r in results if not r['ok']],
              'succeeded': [{'make': r['make'], 'model': r['model'], 'src': r['target']['src'], 'path': r['target']['path'],
                             'upload': r['upload'], 'tried': r['tried']} for r in results if r['ok']],
              'old_files_removed': removed}
    save_json('/tmp/sporty-run-report.json', report)
    print(json.dumps({'ok': report['ok'], 'failed': len(report['failed']), 'old_files_removed': removed}), flush=True)
    return report


def main():
    vehicle_models, vehicle_data = load_vehicle_models()
    if '--plan' in sys.argv:
        plan(vehicle_models, vehicle_data)
    if '--plan-cats' in sys.argv:
        pairs = json.load(open(sys.argv[sys.argv.index('--plan-cats') + 1]))
        out_name = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else 'sporty-car-model-targets.json'
        plan_categories(pairs, vehicle_models, vehicle_data, force='--force' in sys.argv, out_name=out_name)
        return
    if '--fetch' in sys.argv:
        targets = json.load(open(sys.argv[sys.argv.index('--targets') + 1] if '--targets' in sys.argv else TARGETS_PATH))
        only_new = '--resume' in sys.argv
        if only_new:
            done = set()
            rp = '/tmp/sporty-run-report.json'
            if os.path.exists(rp):
                rep = json.load(open(rp))
                done = {(x['make'], x['model']) for x in rep.get('succeeded', [])}
            targets = [t for t in targets if (t['make'], t['model']) not in done]
        if '--only' in sys.argv:
            wanted = {tuple(x.split(':', 1)) for x in sys.argv[sys.argv.index('--only') + 1].split(',')}
            targets = [t for t in targets if (t['make'], t['model']) in wanted]
        workers = 1
        if '--workers' in sys.argv:
            workers = max(1, int(sys.argv[sys.argv.index('--workers') + 1]))
        fetch(targets, vehicle_data, workers, '--no-upload' in sys.argv)


if __name__ == '__main__':
    main()
