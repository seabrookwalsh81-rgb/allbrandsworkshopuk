#!/usr/bin/env python3
"""Add Hyundai OEM diagrams from Catcar.info (Europe EUR catalogue).
Structure: year (st10) -> Europe region (st20) -> model (st30) -> group (st40) -> diagram page (st50).
"""
import base64, html, json, os, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
BRAND = "https://www.catcar.info/hyundai/?lang=en"
MAP = [
    ("ACCENT/SOLARIS", "Accent"), ("ACCENT", "Accent"), ("ELANTRA", "Elantra"), ("SONATA", "Sonata"),
    ("I10", "i10"), ("I20", "i20"), ("I30", "i30"), ("I40", "i40"), ("IX20", "ix20"),
    ("SANTA FE", "Santa Fe"), ("SANTA FE", "Santa Fe"), ("TUCSON", "ix35 / Tucson"), ("IX35", "ix35 / Tucson"),
    ("KONA", "Kona"), ("VELOSTER", "Veloster"), ("GETZ", "Getz"), ("MATRIX", "Matrix"),
    ("TERRACAN", "Terracan"), ("TRAJET", "Trajet"), ("COUPE", "Coupe / Tiburon"), ("ATOS", "Atos"),
    ("PONY", "Pony"), ("EXCEL", "Excel"), ("LANTRA", "Lantra"), ("IONIQ", "Ioniq"), ("PALISADE", "Palisade"),
    ("VENUE", "Venue"), ("BAYON", "Bayon"), ("STARIA", "Staria"),
]
SKIP_GROUP = re.compile(r"^(BODY|TRIM|ACCESSOR)", re.I)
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
    try: return json.loads(re.search(r"sts==(\{.*?\})(?:\|\||$)", d).group(1))
    except Exception:
        try: return json.loads(re.search(r"sts==(\{.*?\})\|\|", d).group(1))
        except Exception: return {}

def stage(d):
    m = re.search(r"st==(\d+)", d.replace(" ", ""))
    return m.group(1) if m else ""

def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()

def parse_page(h, model, series, ys, ye, group, title, source_url):
    m = re.search(r'<img[^>]+src="(https?://ci\.catcar\.info/[^"]+\.(?:png|jpg|gif))"', h)
    img = html.unescape(m.group(1)) if m else ""
    if not img or "NO_IMAGE" in img: return None
    parts = []; seen = set()
    for tr in re.findall(r'<tr[^>]*>([\s\S]*?)</tr>', h):
        tds = re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)
        if len(tds) < 5: continue
        vals = [clean(x) for x in tds]
        code, pn = vals[0], vals[1]
        if len(vals) >= 6 and re.match(r"^\d{4}-\d{2}", vals[2]):
            qty, name, note = vals[3], vals[4], vals[5]
        else:
            qty, name, note = vals[3] if len(vals) > 3 else "", vals[4], " ".join(vals[5:])
        if not pn or not name or pn == "-": continue
        key = (pn, name, note)
        if key in seen: continue
        seen.add(key)
        parts.append({"code": code, "name": name, "partNumber": pn, "comment": note[:160], "qty": qty})
    if not parts: return None
    row = {"make": "Hyundai", "model": model, "series": series, "variant": "", "title": group + " / " + title, "category": "Repair",
           "diagramUrl": img, "sourceUrl": source_url, "parts": parts[:80]}
    if ys: row["ys"] = ys
    if ye: row["ye"] = ye
    return row

def crawl_model(site_model, series, ys, ye, model_url, region_url):
    hm = curl(model_url, region_url)
    groups = [(sts(d).get("40") or "", u) for d, u in links(hm) if stage(d) == "40"]
    rows = []
    for grp, gu in groups:
        if not grp or SKIP_GROUP.search(grp): continue
        hg = curl(gu, model_url)
        diags = [(sts(d).get("50") or "", u) for d, u in links(hg) if stage(d) == "50"]
        picked = [(t, u) for t, u in diags if t and DIAG_WANT.search(t)][:6]
        if not picked: picked = [(t, u) for t, u in diags if t][:4]
        for title, du in picked:
            hp = curl(du, gu)
            row = parse_page(hp, site_model, series, ys, ye, grp, title, du)
            if row: rows.append(row)
    return rows

def main():
    h = curl(BRAND, "https://www.catcar.info/")
    root = links(h)
    year_urls = [(m.group(1), u) for d, u in root if (m := re.match(r"st==10\|\|year==(\d{4})", d))]
    year_urls.sort(key=lambda x: -int(x[0]))
    jobs = []; seen_family = set()
    for yr, yu in year_urls:
        if int(yr) < 2008: break
        hy = curl(yu, BRAND)
        eur = next((u for d, u in links(hy) if "region==EUR" in d), None)
        if not eur: continue
        he = curl(eur, yu)
        models = [(sts(d).get("30") or "", u) for d, u in links(he) if stage(d) == "30"]
        for nm, mu in models:
            base = re.sub(r"^\d{4}\s+", "", nm).strip()
            site = None
            for pat, s in MAP:
                if base.upper().startswith(pat): site = s; break
            if not site or site in seen_family: continue
            seen_family.add(site)
            m = re.search(r"\((\d{4})-\s*(\d{4})?\)", base)
            ys = int(m.group(1)) if m else int(yr)
            ye = int(m.group(2)) if m and m.group(2) else None
            jobs.append((site, base, ys, ye, mu, eur))
            if len(jobs) >= 14: break
        if len(jobs) >= 14: break
    print("jobs", len(jobs), [(j[0], j[1]) for j in jobs], flush=True)
    TMP = "/tmp/hyundai_rows.json"; DONE = "/tmp/hyundai_done.json"
    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    with ThreadPoolExecutor(max_workers=7) as ex:
        futs = {ex.submit(crawl_model, j[0], j[1], j[2], j[3], j[4], j[5]): j[1] for j in jobs if j[1] not in done}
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
    seen = set((r.get("make", ""), r.get("model", ""), r.get("diagramUrl") or "") for r in existing)
    added = 0
    for r in out:
        k = ("Hyundai", r["model"], r["diagramUrl"])
        if k in seen: continue
        seen.add(k); existing.append(r); added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("new", len(out), "added", added, "total", len(existing), "hyundai", sum(1 for r in existing if r["make"] == "Hyundai"), flush=True)

if __name__ == "__main__":
    main()
