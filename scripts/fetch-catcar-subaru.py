#!/usr/bin/env python3
"""Add Subaru OEM diagrams from Catcar.info (Europe LHD catalogue).
Structure: model (st30) -> variant (st40) -> group (st50) -> subgroup diagram page (st60).
"""
import base64, html, json, os, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
BRAND_URL = "https://www.catcar.info/subaru/?lang=en"
MAP = [
    ("FORESTER", "Forester"), ("IMPREZA(", "Impreza"), ("IMPREZA ", "Impreza"), ("XV(", "XV"),
    ("LEGACY", "Legacy"), ("BRZ", "BRZ"), ("WRX/LEVORG", "WRX"), ("TRIBECA", "Tribeca"),
    ("EXIGA", "Exiga Liberty"), ("SVX", "SVX"), ("VIVIO", "Vivio"),
]
GROUP_WANT = re.compile(r"Engine|Chassis|Electrical|Air|Heater|Cool|Fuel|Transmission|Exhaust", re.I)
SUB_WANT = re.compile(r"engine|gasket|timing|cylinder|piston|crank|camshaft|oil|filter|cool|radiator|hose|water pump|starter|alternator|brak|disc|pad|caliper|suspens|shock|spring|axle|wheel|hub|bearing|clutch|gearbox|transmission|driveshaft|fuel|exhaust|battery|lamp|light|inject|turbo|pump|steer|sensor|ignition|mount|heater|blower", re.I)
CAT_RULES = [
    ("Service & Filters", r"filter|oil change|service|spark plug|glow plug|wiper"),
    ("Brakes", r"brak|caliper|disc|pad|abs"),
    ("Engine & Timing", r"timing|chain|belt|tensioner|camshaft|engine|turbo|cylinder|head gasket|crankshaft|piston|injection|injector|gasket|starter|alternator|ignition|mount"),
    ("Cooling & HVAC", r"cool|radiator|heater|air con|hvac|water pump|ventilat|blower|evaporat|condens|air cond"),
    ("Transmission & Driveline", r"gearbox|transmission|clutch|driveshaft|drive shaft|axle|differential|propell|gear lever|gear sel"),
    ("Suspension & Steering", r"suspens|steer|shock|damper|wishbone|track rod|hub|bearing|anti roll|spring"),
    ("Electrical", r"electric|wire|wiring|light|lamp|battery|fuse|sensor|horn|radio|instrument"),
    ("Fuel & Exhaust", r"fuel|exhaust|catalyst|silencer|tank|carburettor|emission|egr"),
]
def classify(text):
    s = text.lower()
    for cat, pat in CAT_RULES:
        if re.search(pat, s): return cat
    return "Repair"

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

def parse_page(h, model, series, group, title, cat, source_url):
    imgs = [html.unescape(x).replace("http://", "https://") for x in re.findall(r'<img[^>]+src="([^"]+)"', h) if "ci.catcar.info" in x]
    img = imgs[0] if imgs else ""
    if not img or "NO_IMAGE" in img: return None
    parts = []
    for code, tr in re.findall(r'<tr name="([^"]+)"[^>]*>([\s\S]*?)</tr>', h):
        tds = re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)
        if len(tds) < 3: continue
        pn = clean(tds[1]); name = clean(tds[2])
        notes = [clean(tds[i]) for i in range(3, len(tds) - 1) if clean(tds[i])] if len(tds) > 4 else []
        if not name or not pn or pn == "-": continue
        parts.append({"code": clean(tds[0]) or code, "name": name, "partNumber": pn, "comment": " · ".join(notes)[:160], "qty": ""})
    if not parts: return None
    cat = classify(group + " " + title + " " + " ".join(p["name"] for p in parts[:15]))
    return {"make": "Subaru", "model": model, "series": series, "variant": "", "title": group + " / " + title + (" — " + parts[0]["name"] if parts else ""), "category": cat,
            "diagramUrl": img, "sourceUrl": source_url, "parts": parts[:80]}

def crawl_model(cat_name, site_model, model_url, region_url):
    h = curl(model_url, region_url)
    variants = [(sts(d).get("40") or "", u) for d, u in links(h) if stage(d) == "40"]
    if not variants: return []
    vu = next((u for v, u in variants if v == "All"), variants[0][1])
    vh = curl(vu, model_url)
    groups = [(sts(d).get("50") or "", u) for d, u in links(vh) if stage(d) == "50" and GROUP_WANT.search(sts(d).get("50") or "")]
    rows = []
    for grp, gu in groups[:5]:
        gh = curl(gu, vu)
        l60 = [(sts(d).get("60") or "", u) for d, u in links(gh) if stage(d) == "60"]
        subs = []; seen = set()
        for sub, su in l60:
            if not sub or sub in seen: continue
            seen.add(sub); subs.append((sub, su))
            if len(subs) >= 10: break
        for sub, su in subs:
            sh = curl(su, gu)
            tcat = classify(grp + " " + sub)
            row = parse_page(sh, site_model, cat_name, grp, sub, tcat, su)
            if row: rows.append(row)
    return rows

def main():
    h = curl(BRAND_URL, "https://www.catcar.info/")
    L = links(h)
    region_url = next((u for d, u in L if "Europe (LHD)" in d), None)
    if not region_url:
        print("no region"); return
    rh = curl(region_url, BRAND_URL)
    models = [(sts(d).get("30") or "", u) for d, u in links(rh) if stage(d) == "30"]
    jobs = []
    for cat, site in MAP:
        for nm, u in models:
            if nm.startswith(cat) and not any(j[0] == nm for j in jobs):
                jobs.append((nm, site, u))
    print("jobs", len(jobs), [(j[0], j[1]) for j in jobs], flush=True)
    OUT_TMP = "/tmp/subaru_rows.json"
    out = json.load(open(OUT_TMP)) if os.path.exists(OUT_TMP) else []
    done = set(json.load(open("/tmp/subaru_done.json"))) if os.path.exists("/tmp/subaru_done.json") else set()
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(crawl_model, nm, site, u, region_url): nm for nm, site, u in jobs if nm not in done}
        for f in as_completed(futs):
            nm = futs[f]
            try: rows = f.result()
            except Exception as e:
                print("err", nm, e, flush=True); rows = []
            out.extend(rows); done.add(nm)
            json.dump(out, open(OUT_TMP, "w"), ensure_ascii=False, separators=(",", ":"))
            json.dump(sorted(done), open("/tmp/subaru_done.json", "w"))
            print("done", nm, "rows", len(rows), "total", len(out), flush=True)
    existing = json.load(open(OUT)) if os.path.exists(OUT) else []
    seen = set((r.get("make", ""), r.get("model", ""), r.get("diagramUrl") or r.get("sourceUrl") or "") for r in existing)
    added = 0
    for r in out:
        k = ("Subaru", r["model"], r["diagramUrl"])
        if k in seen: continue
        seen.add(k); existing.append(r); added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("new", len(out), "added", added, "total", len(existing), "subaru", sum(1 for r in existing if r["make"] == "Subaru"), flush=True)

if __name__ == "__main__":
    main()
