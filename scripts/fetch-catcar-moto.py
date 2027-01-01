#!/usr/bin/env python3
"""Add motorcycle, boat, jet ski and outboard motor OEM diagrams from Catcar.info /moto/ catalogue.
Same output shape as data/oem-diagrams.json plus a "body" field (Motorcycle, Boat, Jet ski, Outboard motor).
"""
import base64, html, json, os, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
TMP = "/tmp/catcar_moto_rows.json"
DONE = "/tmp/catcar_moto_done.json"
BASE = "https://www.catcar.info/moto/?lang=en"

# (category, make in Catcar, site make name, max models, body type)
TARGETS = [
    ("Мотоциклы", "BRP Can-Am", "BRP Can-Am", 1, "Motorcycle"),
    ("Мотоциклы", "Honda", "Honda Motorcycles", 12, "Motorcycle"),
    ("Мотоциклы", "Husaberg", "Husaberg", 2, "Motorcycle"),
    ("Мотоциклы", "Kawasaki", "Kawasaki", 12, "Motorcycle"),
    ("Мотоциклы", "Kymco", "Kymco", 2, "Motorcycle"),
    ("Мотоциклы", "Suzuki", "Suzuki Motorcycles", 12, "Motorcycle"),
    ("Мотоциклы", "Victory", "Victory Motorcycles", 6, "Motorcycle"),
    ("Мотоциклы", "Yamaha", "Yamaha", 12, "Motorcycle"),
    ("Катера", "Sea-Doo", "Sea-Doo", 9, "Boat"),
    ("Катера", "Yamaha", "Yamaha Marine", 5, "Boat"),
    ("Гидроциклы", "Kawasaki", "Kawasaki", 3, "Jet ski"),
    ("Гидроциклы", "Sea-Doo", "Sea-Doo", 15, "Jet ski"),
    ("Гидроциклы", "Yamaha", "Yamaha Marine", 1, "Jet ski"),
    ("Лодочные моторы", "EVINRUDE", "Evinrude", 12, "Outboard motor"),
    ("Лодочные моторы", "Force", "Force", 6, "Outboard motor"),
    ("Лодочные моторы", "Johnson", "Johnson", 9, "Outboard motor"),
    ("Лодочные моторы", "Mariner", "Mariner", 6, "Outboard motor"),
    ("Лодочные моторы", "MERCRUISER", "MerCruiser", 6, "Outboard motor"),
    ("Лодочные моторы", "MERCURY", "Mercury Marine", 6, "Outboard motor"),
    ("Лодочные моторы", "Suzuki", "Suzuki Marine", 12, "Outboard motor"),
    ("Лодочные моторы", "Tohatsu", "Tohatsu", 10, "Outboard motor"),
    ("Лодочные моторы", "Yamaha", "Yamaha Marine", 10, "Outboard motor"),
]

SUB_WANT = re.compile(r"air cleaner|brake|clutch|cylinder|crank|piston|gasket|exhaust|fuel|radiator|cool|oil|pump|starter|alternator|battery|electrical|suspension|fork|shock|swing|wheel|tire|tyre|transmission|gear|drive|propeller|lower unit|steering|handle|ignition|spark|throttle|injector|water|impeller|mount|frame|body|light", re.I)
CAT_RULES = [
    ("Brakes", r"brak|caliper|disc|pad|abs"),
    ("Engine & Timing", r"engine|cylinder|piston|crank|camshaft|valve|clutch|gasket|starter|alternator|ignition|spark|timing|turbo|oil pump|water pump"),
    ("Cooling & HVAC", r"radiator|cool|water|thermostat|fan"),
    ("Fuel & Exhaust", r"fuel|exhaust|injector|throttle|carb|air cleaner|filter|tank|pump"),
    ("Electrical", r"electric|wire|wiring|light|lamp|battery|fuse|sensor|horn|instrument|switch|coil|rectifier|stator|cdi"),
    ("Transmission & Driveline", r"transmission|gear|clutch|drive|propeller|lower unit|shaft|sprocket|chain"),
    ("Suspension & Steering", r"suspension|fork|shock|swing|steer|handle|wheel|hub|bearing|brake|axle"),
    ("Service & Filters", r"filter|oil"),
]


def classify(text):
    s = text.lower()
    for cat, pat in CAT_RULES:
        if re.search(pat, s):
            return cat
    return "Engine & Timing"


def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()


def dec(x):
    try:
        v = urllib.parse.unquote(x.split("l=")[1])
        v = v + "=" * (-len(v) % 4)
        return base64.b64decode(v).decode("utf8", "ignore")
    except Exception:
        return ""


def curl(url, referer):
    for _ in range(3):
        p = subprocess.run(["curl", "-sS", "--http1.1", "-m", "25", "-A", UA, "-e", referer, url], capture_output=True, text=True)
        if len(p.stdout) > 500:
            return p.stdout
    return ""


def links(h):
    out = []
    for x in re.findall(r'href="([^"]+)"', h):
        if "catcar.info" in x and "l=" in x:
            u = html.unescape(x).replace("http://", "https://").replace("&amp;", "&")
            if u.startswith("https://www.catcar.info//"):
                u = u.replace("https://www.catcar.info//", "https://www.catcar.info/")
            d = dec(u)
            if d and u not in [z[1] for z in out]:
                out.append((d, u))
    return out


def sts(d):
    try:
        return json.loads(re.search(r"sts==(\{.*?\})(?:\|\||$)", d).group(1))
    except Exception:
        return {}


def stage(d):
    m = re.search(r"st==(\d+)", d.replace(" ", ""))
    return m.group(1) if m else ""


def family(cat_make, label):
    s = re.sub(r"^Модель\s+\d{4}\s+", "", label).strip()
    s = re.sub(r"\s*[-–]\s*20\d{2}$", "", s).strip()
    s = re.sub(r",\s*20\d{2}$", "", s).strip()
    if cat_make == "BRP Can-Am":
        return "Spyder"
    if cat_make == "Husaberg":
        return re.sub(r"\s+(Chassis|Engine)$", "", s).strip()
    if cat_make in ("Kawasaki", "Kymco"):
        m = re.match(r"^[A-Z0-9-]+\s+(.+?)\s*\(", s)
        if m:
            return m.group(1).strip()
        return re.split(r"\s*\(", s)[0].strip()
    if cat_make == "Victory":
        m = re.search(r"\b(KINGPIN|VEGAS|HAMMER|VISION|JACKPOT|CROSS ROADS|HIGHBALL|GUNNER|JUDGE|BOARDWALK)\b", s.upper())
        return m.group(1).title() if m else s.split()[0].strip()
    if cat_make == "Honda":
        return re.split(r"[ (,\-]", s)[0].strip() or s.split()[0]
    if cat_make == "Yamaha":
        if "WAVERUNNER" in s.upper():
            return "WaveRunner Super Jet"
        if " - " in s:
            return s.split(" - ")[0].strip()
        return s.split("/")[0].strip()
    if cat_make == "Sea-Doo":
        s = re.split(r"\s*\(", s)[0].strip()
        toks = s.split()
        return " ".join(toks[:2]) if len(toks) > 2 else s
    if cat_make == "Mariner":
        s2 = re.sub(r"\s*\(.*$", "", s).strip()
        return " ".join(s2.split()[:2])
    if cat_make in ("EVINRUDE", "Johnson", "Tohatsu", "Force", "Suzuki"):
        tok = re.split(r"[/, ]", s.strip())[0]
        m = re.match(r"^([A-Za-z]+-?[0-9]{1,3})", tok) or re.match(r"^([0-9]{1,3}[A-Za-z]+)", tok)
        return m.group(1) if m else tok
    if cat_make == "MERCURY":
        tok = s.split("/")[0].split()[0]
        return tok[:6]
    if cat_make == "MERCRUISER":
        return s.split("/")[0].split()[0]
    return re.split(r"[ (,\-]", s)[0].strip() or s.split()[0]


def parse_page(h, make, model, series, title, cat, source_url, body):
    imgs = [html.unescape(x).replace("http://", "https://") for x in re.findall(r'<img[^>]+src="([^"]+)"', h) if "ci.catcar.info" in x]
    img = ""
    for x in imgs:
        if "/motocat/" in x:
            img = x
    if not img and imgs:
        img = imgs[0]
    if not img or "NO_IMAGE" in img:
        return None
    parts = []
    for code, tr in re.findall(r'<tr[^>]*name="([^"]+)"[^>]*>([\s\S]*?)</tr>', h):
        tds = [clean(t) for t in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
        if len(tds) < 4:
            continue
        pn = tds[1]
        name = tds[3]
        if not pn or not name or not re.search(r"\d", pn) or len(pn) < 4:
            continue
        if not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-/]{3,}$", pn):
            continue
        note = tds[4] if len(tds) > 4 else ""
        parts.append({"code": code, "name": name[:140], "partNumber": pn, "comment": note[:160], "qty": tds[2]})
    if not parts:
        return None
    return {"make": make, "model": model, "series": series, "variant": "", "title": title, "category": cat,
            "diagramUrl": img, "sourceUrl": source_url, "parts": parts[:80], "body": body}


def crawl_model(site_make, family_name, label, model_url, make_url, body):
    h = curl(model_url, make_url)
    groups, seen = [], set()
    for d, u in links(h):
        if stage(d) != "50":
            continue
        t = sts(d).get("50") or ""
        t = re.sub(r"^(Группа запчастей|Parts group)\s+", "", t, flags=re.I).strip()
        if t and t not in seen:
            seen.add(t)
            groups.append((t, u))
    picked = [g for g in groups if SUB_WANT.search(g[0])][:6]
    if len(picked) < 4:
        have = {g[0] for g in picked}
        for g in groups:
            if g[0] not in have:
                picked.append(g)
                have.add(g[0])
            if len(picked) >= 4:
                break
    rows = []
    for gname, gu in picked:
        gh = curl(gu, model_url)
        row = parse_page(gh, site_make, family_name, label, gname, classify(gname), gu, body)
        if row:
            rows.append(row)
    return rows


def main():
    h = curl(BASE, "https://www.catcar.info/")
    cats = {}
    for d, u in links(h):
        nm = sts(d).get("20")
        if nm and nm not in cats:
            cats[nm] = u
    print("moto categories", list(cats.keys()), flush=True)

    jobs = []
    seen_models = set()
    for catname, cat_make, site_make, limit, body in TARGETS:
        cu = cats.get(catname)
        if not cu:
            print("skip category", catname, flush=True)
            continue
        ch = curl(cu, BASE)
        make_url = None
        for d, u in links(ch):
            if stage(d) == "30" and (sts(d).get("30") or "") == cat_make:
                make_url = u
                break
        if not make_url:
            print("skip make (not found)", cat_make, flush=True)
            continue
        mh = curl(make_url, cu)
        fams = {}
        for d, u in links(mh):
            if stage(d) != "40":
                continue
            label = sts(d).get("40") or ""
            if not label:
                continue
            f = family(cat_make, label)
            if not f:
                continue
            key = site_make + "|" + f
            if key in seen_models:
                continue
            if f not in fams:
                fams[f] = (label, u)
        picked = 0
        for f in sorted(fams, key=lambda x: x.lower()):
            if picked >= limit:
                break
            key = site_make + "|" + f
            if key in seen_models:
                continue
            seen_models.add(key)
            label, mu = fams[f]
            jobs.append((site_make, f, label, mu, make_url, body))
            picked += 1
    print("moto model jobs", len(jobs), flush=True)

    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    todo = [j for j in jobs if (j[0] + "|" + j[1]) not in done]

    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(crawl_model, *j): j for j in todo}
        for f in as_completed(futs):
            j = futs[f]
            key = j[0] + "|" + j[1]
            try:
                rows = f.result()
            except Exception as e:
                print("err", j[0], j[1], e, flush=True)
                rows = []
            out.extend(rows)
            done.add(key)
            json.dump(out, open(TMP, "w"), ensure_ascii=False, separators=(",", ":"))
            json.dump(sorted(done), open(DONE, "w"))
            print("done", j[0], "|", j[1], "rows", len(rows), "total", len(out), flush=True)

    existing = json.load(open(OUT)) if os.path.exists(OUT) else []
    seen = set((r.get("diagramUrl") or r.get("sourceUrl") or "") for r in existing)
    added = 0
    for r in out:
        key = r.get("diagramUrl") or r.get("sourceUrl") or ""
        if key in seen:
            continue
        seen.add(key)
        existing.append(r)
        added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    by = {}
    for r in existing:
        by[r.get("make")] = by.get(r.get("make"), 0) + 1
    print("new diagrams", added, "total", len(existing), "makes", len(by), flush=True)


if __name__ == "__main__":
    main()
