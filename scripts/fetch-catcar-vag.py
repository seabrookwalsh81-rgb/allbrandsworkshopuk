#!/usr/bin/env python3
"""Add Skoda and SEAT OEM diagrams from Catcar.info /audivw/ catalogue.
Structure: brand (st20) -> model (st40) -> year (st50) -> group (st60) -> diagram page (st70).
"""
import base64, html, json, os, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
BRAND_URL = "https://www.catcar.info/audivw/?lang=en"
MODEL_MAP = {
    "SKODA": [("Citigo", "Citigo"), ("Fabia", "Fabia"), ("Karoq", "Karoq"), ("Kodiaq", "Kodiaq"), ("Octavia", "Octavia"),
              ("Rapid", "Rapid"), ("Roomster", "Roomster"), ("Superb", "Superb"), ("Yeti", "Yeti"), ("Favorit", "Favorit"), ("Felicia", "Felicia")],
    "SEAT": [("Alhambra", "Alhambra"), ("Altea", "Altea"), ("Arona", "Arona"), ("Arosa", "Arosa"), ("Ateca", "Ateca"),
             ("Cordoba", "Cordoba"), ("Exeo", "Exeo"), ("Ibiza", "Ibiza"), ("Leon", "Leon"), ("Mii", "Mii"), ("Toledo", "Toledo")],
}
MAKE_NAME = {"SKODA": "Škoda", "SEAT": "SEAT"}
GROUP_WANT = re.compile(r"Engine|Fuel|Cool|Gearbox|Clutch|Front axle|Rear axle|Wheels|Brakes|Electrics|Steering|Exhaust", re.I)
DIA_CAP = 4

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

def parse_diagram(h, make, model, series, year, group, code, source_url):
    m = re.search(r'<img[^>]+src="(https?://ci\.catcar\.info/[^"]+\.(?:png|jpg|gif))"', h)
    img = html.unescape(m.group(1)) if m else ""
    if not img or "NO_IMAGE" in img: return None
    parts = []; seen = set()
    for tr in re.findall(r'<tr[^>]*>([\s\S]*?)</tr>', h):
        tds = re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)
        if len(tds) < 5: continue
        v = [clean(x) for x in tds]
        c, pn, name = v[0], (v[2] or v[1]), v[3]
        note = v[4] if len(v) > 4 else ""
        qty = v[5] if len(v) > 5 else ""
        if not pn or not name: continue
        k = (pn, name, note)
        if k in seen: continue
        seen.add(k)
        parts.append({"code": c, "name": name, "partNumber": pn, "comment": note[:160], "qty": qty})
    if not parts: return None
    title = group + " / " + code + " — " + parts[0]["name"]
    return {"make": make, "model": model, "series": series, "variant": year, "title": title, "category": "Repair",
            "diagramUrl": img, "sourceUrl": source_url, "parts": parts[:80], "ys": int(year), "ye": int(year)}

def crawl_year(make, site, series, year, year_url, model_url):
    hy = curl(year_url, model_url)
    groups = [(sts(d).get("60") or "", u) for d, u in links(hy) if stage(d) == "60" and GROUP_WANT.search(sts(d).get("60") or "")]
    rows = []
    for grp, gu in groups[:5]:
        hg = curl(gu, year_url)
        diags = [(sts(d).get("70") or "", u) for d, u in links(hg) if stage(d) == "70"]
        for code, du in diags[:DIA_CAP]:
            hp = curl(du, gu)
            row = parse_diagram(hp, make, site, series, year, grp, code, du)
            if row: rows.append(row)
    return rows

def main():
    h = curl(BRAND_URL, "https://www.catcar.info/")
    root = links(h)
    brand_urls = {}
    for d, u in root:
        m = re.search(r'"20":"(SKODA|SEAT)"', d)
        if m: brand_urls[m.group(1)] = u
    jobs = []
    for brand, mu_list in MODEL_MAP.items():
        bu = brand_urls.get(brand)
        if not bu: continue
        hb = curl(bu, BRAND_URL)
        models = [(sts(d).get("40") or "", u) for d, u in links(hb) if stage(d) == "40"]
        used = set()
        for catname, mu in models:
            site = None; chosen = None
            for pat, s in mu_list:
                if catname.lower().startswith(pat.lower()) and s not in used:
                    site = s; chosen = catname; break
            if not site: continue
            used.add(site)
            hm = curl(mu, bu)
            years = []
            for d, u in links(hm):
                if stage(d) != "50": continue
                y = sts(d).get("50") or ""
                my = re.match(r"(\d{4})", y)
                if my and sts(d).get("60") is None and int(my.group(1)) >= 1995:
                    if y not in [z[0] for z in years]:
                        years.append((y, int(my.group(1)), u))
            years.sort(key=lambda x: -x[1])
            picked = []; seen_y = set()
            for y, yn, yu in years:
                if yn in seen_y: continue
                seen_y.add(yn); picked.append((y, yn, yu))
                if len(picked) >= 2: break
            for y, yn, yu in picked:
                jobs.append((MAKE_NAME[brand], site, chosen + " " + y, str(yn), yu, mu))
            print("model", brand, site, "years", [j[3] for j in jobs if j[1] == site and j[0] == MAKE_NAME[brand]], flush=True)
            if len(used) >= 7: break
    print("jobs", len(jobs), flush=True)
    TMP = "/tmp/vag_rows.json"; DONE = "/tmp/vag_done.json"
    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(crawl_year, j[0], j[1], j[2], j[3], j[4], j[5]): j[0] + "|" + j[1] + "|" + j[3] for j in jobs
                if (j[0] + "|" + j[1] + "|" + j[3]) not in done}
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
        k = (r["make"], r["model"], r.get("sourceUrl") or r["diagramUrl"])
        if k in seen: continue
        seen.add(k); existing.append(r); added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("new", len(out), "added", added, "total", len(existing), "skoda", sum(1 for r in existing if r["make"] == "Škoda"), "seat", sum(1 for r in existing if r["make"] == "SEAT"), flush=True)

if __name__ == "__main__":
    main()
