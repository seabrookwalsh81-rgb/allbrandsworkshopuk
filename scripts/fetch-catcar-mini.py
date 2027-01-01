#!/usr/bin/env python3
"""Add MINI OEM diagrams from Catcar.info /bmw/ catalogue (Mini marque).
Structure: model (st30) -> variant (st40) -> region group (st50) -> subgroup (st60) -> diagram page (st70).
"""
import base64, html, json, os, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
BRAND = "https://www.catcar.info/bmw/?lang=en"
WANT_SUB = re.compile(r"engine|exhaust|fuel|cool|radiator|clutch|gearbox|transmission|brake|front axle|rear axle|steering|suspension|electrical|lighting|heating|air conditioning", re.I)
SKIP_SUB = re.compile(r"technical literature|scope|retrofit|special tool|body|seat|trim|audio|communication|instrument", re.I)

def dec(x):
    try: return base64.b64decode(urllib.parse.unquote(x.split("&l=")[1].replace("&amp;", ""))).decode("utf8", "ignore")
    except Exception: return ""

def curl(url, referer):
    for _ in range(3):
        p = subprocess.run(["curl", "-sS", "--http1.1", "-m", "25", "-A", UA, "-e", referer, url], capture_output=True, text=True)
        if len(p.stdout) > 500: return p.stdout
    return ""

def links(h):
    out = []
    for x in re.findall(r'href="([^"]*catcar\.info/[^"]*&l=[^"]+)"', h):
        u = x.replace("http://", "https://").replace("&amp;", "&")
        d = dec(u)
        if d and u not in [z[1] for z in out]: out.append((d, u))
    return out

def sts(d):
    try: return json.loads(re.search(r"sts==(\{.*?\})", d).group(1))
    except Exception: return {}

def stage(d):
    m = re.search(r"st={1,2}(\d+)", d.replace(" ", ""))
    return m.group(1) if m else ""

def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()

def site_model(cat):
    c = cat.upper()
    if "CLUBMAN" in c: return "Clubman"
    if "CABRIO" in c: return "Convertible"
    if "COUP" in c: return "Coupe"
    if "ROADSTER" in c: return "Roadster"
    if "COUNTRYMAN" in c: return "Countryman"
    if "PACEman".upper() in c: return "Paceman"
    if re.search(r"MINI (R|F)\d", c): return "Hatch"
    return None

def parse_page(h, site, series, variant, sub, title, source_url):
    imgs = [html.unescape(x).replace("http://", "https://") for x in re.findall(r'<img[^>]+src="([^"]+)"', h) if "ci.catcar.info" in x]
    img = next((x for x in imgs if "data/PNG/" in x or "data/JPG/" in x), "")
    if not img or "NO_IMAGE" in img: return None
    parts = []; seen = set()
    for code, tr in re.findall(r'<tr[^>]*name="([^"]*)"[^>]*>([\s\S]*?)</tr>', h):
        tds = re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)
        if len(tds) < 6: continue
        v = [clean(x) for x in tds]
        pn = v[5]; name = v[1]; qty = v[4]; date = v[3]; extra = v[2]
        if not pn or not name or pn in ("-", ""): continue
        k = (pn, name)
        if k in seen: continue
        seen.add(k)
        note = " · ".join([x for x in (extra, date) if x and x != "-"])[:160]
        parts.append({"code": code, "name": name, "partNumber": pn, "comment": note, "qty": qty if qty not in ("-", "") else ""})
    if not parts: return None
    return {"make": "MINI", "model": site, "series": series, "variant": variant, "title": sub + " / " + title,
            "category": "Repair", "diagramUrl": img, "sourceUrl": source_url, "parts": parts[:80]}

def crawl_model(cat, site, mu, mini_url):
    hm = curl(mu, mini_url)
    variants = [(sts(d).get("40") or "", u) for d, u in links(hm) if stage(d) == "40"]
    rows = []
    for var, vu in variants[:2]:
        hv = curl(vu, mu)
        regs = [(sts(d).get("50") or "", u) for d, u in links(hv) if stage(d) == "50"]
        reg = next((u for r, u in regs if r.upper() == "ECE"), regs[0][1] if regs else None)
        if not reg: continue
        hr = curl(reg, vu)
        subs = [(sts(d).get("60") or "", u) for d, u in links(hr) if stage(d) == "60"]
        picked = []; seen_s = set()
        for sub, su in subs:
            if not sub or sub in seen_s or SKIP_SUB.search(sub) or not WANT_SUB.search(sub): continue
            seen_s.add(sub); picked.append((sub, su))
            if len(picked) >= 6: break
        for sub, su in picked:
            hs = curl(su, reg)
            diags = [(sts(d).get("70") or "", u) for d, u in links(hs) if stage(d) == "70"]
            for title, du in diags[:3]:
                hp = curl(du, su)
                row = parse_page(hp, site, cat, var, sub, title, du)
                if row: rows.append(row)
    return rows

def main():
    h = curl(BRAND, "https://www.catcar.info/")
    mini_url = next((u for d, u in links(h) if '"20":"Mini"' in d), None)
    if not mini_url:
        print("no Mini marque"); return
    h1 = curl(mini_url, BRAND)
    models = [(sts(d).get("30") or "", u) for d, u in links(h1) if stage(d) == "30"]
    jobs = []
    for cat, mu in models:
        site = site_model(cat)
        if site: jobs.append((cat, site, mu))
    print("jobs", len(jobs), [(j[1], j[0]) for j in jobs], flush=True)
    TMP = "/tmp/mini_rows.json"; DONE = "/tmp/mini_done.json"
    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    with ThreadPoolExecutor(max_workers=7) as ex:
        futs = {ex.submit(crawl_model, j[0], j[1], j[2], mini_url): j[0] for j in jobs if j[0] not in done}
        for f in as_completed(futs):
            key = futs[f]
            try: rows = f.result()
            except Exception as e:
                print("err", key, e, flush=True); rows = []
            out.extend(rows); done.add(key)
            json.dump(out, open(TMP, "w"), ensure_ascii=False, separators=(",", ":"))
            json.dump(sorted(done), open(DONE, "w"))
            print("done", key, "rows", len(rows), "total", len(out), flush=True)
    existing = json.load(open(OUT)) if os.path.exists(OUT) else []
    seen = set((r.get("make", ""), r.get("model", ""), r.get("sourceUrl") or r.get("diagramUrl") or "") for r in existing)
    added = 0
    for r in out:
        k = ("MINI", r["model"], r.get("sourceUrl") or r["diagramUrl"])
        if k in seen: continue
        seen.add(k); existing.append(r); added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("new", len(out), "added", added, "total", len(existing), "mini", sum(1 for r in existing if r["make"] == "MINI"), flush=True)

if __name__ == "__main__":
    main()
