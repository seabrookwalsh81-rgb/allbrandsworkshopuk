#!/usr/bin/env python3
"""Add Lexus OEM diagrams from Catcar.info /toyota/ catalogue (Europe market).
Structure: model catalog (st30) -> variant (st60) -> diagram page (st70).
Part numbers load from the st80 code page linked from each diagram table row.
"""
import base64, html, json, os, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
BRAND = "https://www.catcar.info/toyota/?lang=en"
DIAG_WANT = re.compile(r"engine|gasket|piston|crank|camshaft|timing|belt|chain|oil|filter|cool|radiator|hose|water pump|starter|alternator|brak|disc|pad|caliper|suspens|shock|spring|axle|wheel|hub|bearing|clutch|gearbox|transmission|driveshaft|fuel|exhaust|battery|lamp|light|inject|turbo|pump|steer|sensor|ignition|mount|heater|blower|compressor|condenser|evaporator|mirror|wiper|bumper|door|seat|airbag", re.I)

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
    if c.startswith("LEXUS CT200H"): return "CT"
    if c.startswith("LEXUS ES"): return "ES"
    if c.startswith("LEXUS GS F"): return "GS F"
    if c.startswith("LEXUS GS"): return "GS"
    if c.startswith("LEXUS GX460"): return "GX"
    if c.startswith("LEXUS IS F"): return "IS"
    if c.startswith("LEXUS IS"): return "IS"
    if c.startswith("LEXUS LFA"): return "LFA"
    if c.startswith("LEXUS LS"): return "LS"
    if c.startswith("LEXUS LX"): return "LX"
    if c.startswith("LEXUS NX"): return "NX"
    if c.startswith("LEXUS RC F"): return "RC F"
    if c.startswith("LEXUS RC"): return "RC"
    if c.startswith("LEXUS RX"): return "RX"
    if c.startswith("LEXUS SC430"): return "SC"
    return None

def parse_diagram(h, site, series, variant, title, source_url):
    m = re.search(r'<img[^>]+src="(https?://ci\.catcar\.info/[^"]+\.(?:png|jpg|gif))"', h)
    img = html.unescape(m.group(1)) if m else ""
    if img.startswith("//"): img = "https:" + img
    if not img or "NO_IMAGE" in img: return None
    parts = []
    seen_codes = set()
    for mm in re.finditer(r'<tr[^>]*name="([^"]*)"[^>]*onclick="getArticles\(this,\s*[\'"]([^\'"]+)', h):
        code = mm.group(1); tok = mm.group(2)
        if not code or code in seen_codes: continue
        seen_codes.add(code)
        if len(parts) >= 10: break
        tr = h[mm.start():mm.start() + 3000]
        tds = re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)
        if len(tds) < 2: continue
        name = clean(tds[1]) or clean(tds[0])
        if not name: continue
        u80 = "https://www.catcar.info/toyota/?lang=en&l=" + urllib.parse.quote(tok)
        h80 = curl(u80, source_url)
        pns = re.findall(r'\b\d{5}-[0-9A-Z]{4,5}\b', clean(h80))
        if not pns: continue
        parts.append({"code": code, "name": name, "partNumber": pns[0], "comment": "", "qty": ""})
    return {"make": "Lexus", "model": site, "series": series, "variant": variant, "title": title, "category": "Repair",
            "diagramUrl": img, "sourceUrl": source_url, "parts": parts}

def crawl_model(cat, site, mu, euro_url):
    hm = curl(mu, euro_url)
    variants = [(sts(d).get("60") or "", u) for d, u in links(hm) if stage(d) == "60"]
    # keep one variant per model code base
    picked = []; seen_code = set()
    for var, vu in variants:
        base = re.sub(r"[LR]$", "", var)
        if not var or base in seen_code: continue
        seen_code.add(base); picked.append((var, vu))
        if len(picked) >= 2: break
    series = re.sub(r"\s+\d{5,}$", "", cat).strip()
    rows = []
    for var, vu in picked:
        hv = curl(vu, mu)
        diags = [(sts(d).get("70") or "", u) for d, u in links(hv) if stage(d) == "70"]
        want = [(t, u) for t, u in diags if t and DIAG_WANT.search(t)][:6]
        if not want: want = diags[:4]
        for title, du in want:
            hp = curl(du, vu)
            row = parse_diagram(hp, site, series, var, title, du)
            if row: rows.append(row)
    return rows

def main():
    h = curl(BRAND, "https://www.catcar.info/")
    euro_url = next((u for d, u in links(h) if "market==euro" in d), None)
    if not euro_url:
        print("no euro market"); return
    h1 = curl(euro_url, BRAND)
    models = [(sts(d).get("30") or "", u) for d, u in links(h1) if stage(d) == "30"]
    jobs = []; seen_site = set()
    for cat, mu in models:
        site = site_model(cat)
        if not site or site in seen_site: continue
        seen_site.add(site)
        jobs.append((cat, site, mu))
    print("jobs", len(jobs), [(j[1], j[0]) for j in jobs], flush=True)
    TMP = "/tmp/lexus_rows.json"; DONE = "/tmp/lexus_done.json"
    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = {ex.submit(crawl_model, j[0], j[1], j[2], euro_url): j[0] for j in jobs if j[0] not in done}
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
        k = ("Lexus", r["model"], r.get("sourceUrl") or r["diagramUrl"])
        if k in seen: continue
        seen.add(k); existing.append(r); added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("new", len(out), "added", added, "total", len(existing), "lexus", sum(1 for r in existing if r["make"] == "Lexus"), flush=True)

if __name__ == "__main__":
    main()
