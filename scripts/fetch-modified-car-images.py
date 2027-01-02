#!/usr/bin/env python3
"""Add sporty / modified car photos from Wikimedia Commons to data/vehicle-images.json.

Each target names one exact Commons file (free licence: CC0, public domain, CC BY or CC BY-SA).
The photo is downloaded, the background is removed with rembg (u2net), the largest object is
kept, the car is turned to face left when it faces right, and the cut-out is placed on the
same 400x250 transparent card as the rest of the site photos.

Run with the image virtualenv that has rembg, onnxruntime, numpy and Pillow:
  /tmp/pyenv/bin/python scripts/fetch-modified-car-images.py [--dry] [--no-upload]
Then upload the new files (done by default when SUPABASE_SERVICE_ROLE_KEY is set).
"""
import json, os, re, sys, time, hashlib, urllib.request, urllib.parse
from collections import deque
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
IMG_DIR = os.path.join(DATA, 'images')
MANIFEST = os.path.join(DATA, 'vehicle-images.json')
CACHE = os.environ.get('MODIFIED_IMG_CACHE', '/tmp/modified-car-cache')
BUCKET = 'vehicle-images'
SUPABASE = 'https://mgluitlhxwygauyseqeb.supabase.co'
KEY = re.sub(r'\s+', '', os.environ.get('SUPABASE_SERVICE_ROLE_KEY', ''))
UA = {'User-Agent': 'AllBrandsWorkshopUK/1.0 (https://allbrandsworkshopuk.elegant-drip.workers.dev; vehicle photo research)'}
OUT_W, OUT_H, PAD = 400, 250, 16
DRY = '--dry' in sys.argv
NO_UPLOAD = '--no-upload' in sys.argv

# make, exact model name in vehicles.js, Commons file title, output folder/file, model first year
TARGETS = json.load(open(os.path.join(ROOT, 'scripts', 'modified-car-targets.json')))

def alnum(s):
    import unicodedata
    s = unicodedata.normalize('NFKD', str(s or ''))
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r'[^a-z0-9]+', '', s)

def slug(s):
    import unicodedata
    s = unicodedata.normalize('NFKD', str(s or ''))
    s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r'^-+|-+$', '', re.sub(r'[^a-z0-9]+', '-', s))

def ensure_dir(p):
    os.makedirs(p, exist_ok=True)

def strip_html(v):
    v = re.sub(r'<[^>]*>', ' ', str(v or ''))
    for a, b in (('&amp;', '&'), ('&#0*39;', "'"), ('&quot;', '"'), ('&nbsp;', ' ')):
        v = v.replace(a, b)
    return re.sub(r'\s+', ' ', v).strip()

def clean_artist(v):
    # Strip HTML tags, then drop any cut-off tag tail (cached artist strings can be truncated mid-link).
    s = strip_html(v)
    i = s.rfind('<')
    if i != -1:
        s = s[:i]
    return s[:90].strip(' ,;')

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

def commons_info(title):
    p = {'action': 'query', 'format': 'json', 'titles': title, 'prop': 'imageinfo',
         'iiprop': 'url|extmetadata|mime|size', 'iiurlwidth': '1200'}
    u = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(p)
    for i in range(5):
        try:
            d = json.loads(http_get(u))
            pages = d.get('query', {}).get('pages', {}) or {}
            for pg in pages.values():
                ii = (pg.get('imageinfo') or [None])[0]
                if not ii:
                    continue
                em = ii.get('extmetadata', {})
                return {
                    'title': pg.get('title', title),
                    'license': strip_html(em.get('LicenseShortName', {}).get('value', '')),
                    'artist': strip_html(em.get('Artist', {}).get('value', ''))[:90],
                    'url': ii.get('url'), 'thumb': ii.get('thumburl') or ii.get('url'),
                    'desc': ii.get('descriptionurl', ''),
                    'w': ii.get('width'), 'h': ii.get('height'),
                }
            return None
        except Exception as e:
            if '429' in str(e):
                time.sleep(12 * (i + 1)); continue
            raise
    return None

def cached_info(title):
    for cache in ('/tmp/tuned_probe_cache.json', '/tmp/tuned_probe_cache2.json', '/tmp/tuned_probe2_cache.json'):
        if not os.path.exists(cache):
            continue
        try:
            d = json.load(open(cache))
        except Exception:
            continue
        if isinstance(d.get('__titles'), dict) and title in d['__titles']:
            r = d['__titles'][title]
            if r.get('url'):
                return {'title': r['title'], 'license': r.get('license', ''), 'artist': clean_artist(r.get('artist', '')),
                        'url': r.get('url'), 'thumb': r.get('thumb') or r.get('url'), 'desc': r.get('desc', ''),
                        'w': r.get('w'), 'h': r.get('h')}
        for rows in d.values():
            if not isinstance(rows, list):
                continue
            for r in rows:
                if isinstance(r, dict) and r.get('title') == title and r.get('url'):
                    return {'title': r['title'], 'license': r.get('license', ''), 'artist': clean_artist(r.get('artist', '')),
                            'url': r.get('url'), 'thumb': r.get('thumb') or r.get('url'), 'desc': r.get('desc', ''),
                            'w': r.get('w'), 'h': r.get('h')}
    return commons_info(title)

# ---------- image processing ----------
def largest_component(alpha):
    import numpy as np
    mask = (alpha >= 16).astype(np.uint8)
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best, best_size = None, 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not seen[y, x]:
                q = deque([(y, x)]); seen[y, x] = True; comp = []
                while q:
                    cy, cx = q.popleft(); comp.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; q.append((ny, nx))
                if len(comp) > best_size:
                    best_size, best = len(comp), comp
    keep = np.zeros_like(mask, dtype=np.uint8)
    if best:
        for y, x in best:
            keep[y, x] = 1
    return keep

def looks_right_facing(rgba):
    """Same rule as scripts/fetch-vehicle-images.mjs: a lower front end means the car faces right."""
    import numpy as np
    a = rgba[:, :, 3]
    h, w = a.shape
    # reduce to ~96 columns
    cols = max(8, min(96, w))
    step = w / cols
    tops, bots = [], []
    for ci in range(cols):
        x0, x1 = int(ci * step), max(int((ci + 1) * step), int(ci * step) + 1)
        seg = a[:, x0:x1] > 48
        ys = np.where(seg.any(axis=1))[0]
        if len(ys):
            tops.append(ys.min()); bots.append(ys.max())
        else:
            tops.append(h); bots.append(-1)
    heights = [max(0, b - t + 1) if b >= 0 else 0 for t, b in zip(tops, bots)]
    span = len(heights)
    if not any(heights):
        return False
    def avg(a0, b0):
        seg = heights[int(span * a0):max(int(span * b0), int(span * a0) + 1)]
        return sum(seg) / len(seg) if seg else 0
    left, right = avg(0.08, 0.30), avg(0.70, 0.92)
    max_h = max(heights)
    return (left - right) > max_h * 0.05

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
    chans = []
    for i in range(4):
        ch = Image.fromarray(pre[:, :, i].astype(np.uint8), 'L').resize((nw, nh), Image.LANCZOS)
        chans.append(np.array(ch).astype(np.float32))
    na = (chans[3] / 255.0)[:, :, None]
    rgb = np.where(na > 0.001, np.stack(chans[0:3], axis=2) / np.maximum(na, 0.001), 0)
    out = np.dstack([np.clip(rgb, 0, 255), chans[3]]).astype(np.uint8)
    canvas = Image.new('RGBA', (OUT_W, OUT_H), (0, 0, 0, 0))
    canvas.alpha_composite(Image.fromarray(out, 'RGBA'), ((OUT_W - nw) // 2, (OUT_H - nh) // 2))
    ensure_dir(os.path.dirname(out_path))
    canvas.save(out_path, optimize=True)
    return {'flipped': bool(flipped), 'w': int(nw), 'h': int(nh), 'bytes': os.path.getsize(out_path)}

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
        except Exception as e:
            if i == 3:
                raise
            time.sleep(2 * (i + 1))

def main():
    ensure_dir(CACHE)
    manifest = json.load(open(MANIFEST))
    manifest.setdefault('models', {})
    results = []
    for t in TARGETS:
        make, model, title = t['make'], t['model'], t['src']
        if not title.startswith('File:'):
            title = 'File:' + title
        rel = t['path']
        out_path = os.path.join(IMG_DIR, rel)
        try:
            info = cached_info(title)
            if not info or not info.get('url'):
                results.append({'make': make, 'model': model, 'status': 'no metadata', 'src': title}); print('NO META', make, model, title); continue
            lic = info.get('license', '')
            if not re.search(r'CC0|Public domain|CC BY', lic, re.I):
                results.append({'make': make, 'model': model, 'status': 'bad licence ' + lic}); print('SKIP LICENCE', make, model, lic); continue
            if DRY:
                print('DRY', make, model, '|', title, '|', lic, '|', info.get('artist'), '|', info.get('w'), 'x', info.get('h'))
                continue
            dl = info.get('thumb') or info['url']
            key = hashlib.sha1((title + '|' + str(dl)).encode()).hexdigest()[:16]
            src_path = os.path.join(CACHE, key + '.jpg')
            if not os.path.exists(src_path):
                open(src_path, 'wb').write(http_get(dl)); time.sleep(0.6)
            res = process_cutout(src_path, out_path)
            artist = info.get('artist') or 'Wikimedia Commons'
            credit = f"{artist} · {lic}" if lic else artist
            mkey = alnum(make) + '|' + alnum(model)
            manifest['models'][mkey] = {
                'image': rel, 'make': make, 'model': model, 'latestFrom': int(t.get('year') or 0),
                'credit': credit, 'license': lic, 'creditUrl': info.get('desc') or '',
                'sourceTitle': title, 'via': 'Wikimedia Commons tuned/modified photo',
            }
            results.append({'make': make, 'model': model, 'status': 'ok', 'path': rel, **res})
            print('OK', make, model, '->', rel, res, '|', credit)
            if KEY and not NO_UPLOAD:
                try:
                    upload(rel, out_path)
                except Exception as e:
                    print('  upload failed', e)
        except Exception as e:
            results.append({'make': make, 'model': model, 'status': 'error', 'error': str(e)})
            print('ERR', make, model, e)
    if not DRY:
        manifest['generated'] = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        tmp = MANIFEST + '.tmp'
        json.dump(manifest, open(tmp, 'w'), indent=1)
        os.replace(tmp, MANIFEST)
        print('manifest updated; model entries now', len(manifest['models']))
    print(json.dumps({'ok': sum(1 for r in results if r.get('status') == 'ok'), 'total': len(TARGETS)}))

if __name__ == '__main__':
    main()
