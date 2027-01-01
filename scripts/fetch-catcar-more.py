#!/usr/bin/env python3
"""Add more makes to data/oem-diagrams.json from Catcar.info public catalogues:
  - Chrysler US/Mopar catalogue: Jeep, Dodge, Ram, Chrysler, Fiat (2017 model year)
  - SsangYong catalogue
Same output shape as data/oem-diagrams.json. Diagram image links and part numbers only.
"""
import base64, html, json, os, re, subprocess, unicodedata, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
TMP = "/tmp/catcar_more_rows.json"
DONE = "/tmp/catcar_more_done.json"

CAT_WANT = re.compile(r"Engine|Lubricating|Fuel|Intake|Cooling|Battery|Alternator|Starting|Brake|Steering|Suspension|Chassis|Power Train|Transmission|Clutch|Lighting|Electrical", re.I)
SUB_WANT = re.compile(r"engine|timing|cyl|piston|crank|gasket|valve|turbo|inject|filter|oil|pump|sens|starter|alternator|brak|disc|pad|caliper|suspens|shock|spring|axle|wheel|hub|bearing|clutch|gearbox|transmission|driveshaft|fuel|exhaust|cool|radiator|hose|water|battery|lamp|light|steer|cylinder|mount|ignition|spark|belt", re.I)
CAT_RULES = [
    ("Service & Filters", r"filter|oil change|service|spark plug|glow plug|wiper|emission"),
    ("Brakes", r"brak|caliper|disc|pad|abs"),
    ("Engine & Timing", r"timing|chain|belt|tensioner|camshaft|engine|turbo|cylinder|head gasket|crankshaft|piston|injection|injector|gasket|starter|alternator|ignition|clutch"),
    ("Cooling & HVAC", r"cool|radiator|heater|air con|hvac|water pump|ventilat|blower|evaporat|condens"),
    ("Transmission & Driveline", r"gearbox|transmission|clutch|driveshaft|drive shaft|axle|differential|propell|power train|four wheel|front wheel"),
    ("Suspension & Steering", r"suspens|steer|shock|damper|wishbone|track rod|hub|bearing|anti roll|spring|cradle|stabilizer"),
    ("Electrical", r"electric|wire|wiring|light|lamp|battery|fuse|sensor|horn|radio|instrument|starter|alternator"),
    ("Fuel & Exhaust", r"fuel|exhaust|catalyst|silencer|tank|carburettor|egr"),
    ("Cooling & HVAC", r"lubricat|oil system|oil"),
]


def classify(text):
    s = text.lower()
    for cat, pat in CAT_RULES:
        if re.search(pat, s):
            return cat
    return "Repair"


def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()


def dec(x):
    try:
        return base64.b64decode(urllib.parse.unquote(x.split("&l=")[1].replace("&amp;", ""))).decode("utf8", "ignore")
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
    for x in re.findall(r'href="([^"]*catcar\.info/[^"]*&l=[^"]+)"', h):
        u = x.replace("http://", "https://").replace("&amp;", "&")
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


def parse_page(h, make, model, series, title, cat, source_url, kind):
    imgs = [html.unescape(x).replace("http://", "https://") for x in re.findall(r'<img[^>]+src="([^"]+)"', h) if "ci.catcar.info" in x]
    img = ""
    for x in imgs:
        if "_cgm/" in x or "/SGroup/" in x:
            img = x
    if not img and imgs:
        img = imgs[-1]
    if not img or "NO_IMAGE" in img:
        return None
    parts = []
    for code, tr in re.findall(r'<tr[^>]*name="([^"]+)"[^>]*>([\s\S]*?)</tr>', h):
        tds = [clean(t) for t in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
        if kind == "mopar":
            if len(tds) < 11:
                continue
            pn, desc, qty = tds[1], tds[2], tds[10]
            if not re.match(r"^[A-Z0-9][A-Z0-9.\-/]{4,}$", pn or "") or not re.search(r"\d", pn):
                continue
            name = title
            note = " ".join(x for x in [desc, tds[3] if len(tds) > 3 else "", ("Engine: " + tds[6]) if len(tds) > 6 and tds[6] else ""] if x)
        else:  # ssangyong
            if len(tds) < 6:
                continue
            pn, name = tds[1], tds[2]
            if not re.match(r"^[A-Z0-9][A-Z0-9.\-/]{4,}$", pn or "") or not re.search(r"\d", pn) or not name:
                continue
            qty = tds[4]
            note = " ".join(x for x in [tds[3], tds[5]] if x)
        parts.append({"code": code, "name": name[:140], "partNumber": pn, "comment": note[:160], "qty": qty})
    if not parts:
        return None
    return {"make": make, "model": model, "series": series, "variant": "", "title": title, "category": cat,
            "diagramUrl": img, "sourceUrl": source_url, "parts": parts[:80]}


def sub_label(text):
    s = re.sub(r"^\d+\s+\d*\s*", "", text or "").strip()
    return s or (text or "Diagram")


def crawl_mopar(make, model, label, model_url, brand_url):
    h = curl(model_url, brand_url)
    cats = [(sts(d).get("40") or "", u) for d, u in links(h) if stage(d) == "40"]
    picked = [(c, u) for c, u in cats if c and CAT_WANT.search(c)][:10]
    rows, leaves = [], 0
    for cat, cu in picked:
        ch = curl(cu, model_url)
        subs, seen = [], set()
        for d, su in links(ch):
            if stage(d) != "50":
                continue
            nm = sts(d).get("50") or ""
            if nm and nm not in seen:
                seen.add(nm)
                subs.append((nm, su))
        subs = [(nm, su) for nm, su in subs if SUB_WANT.search(nm)] or subs[:2]
        for nm, su in subs[:3]:
            if leaves >= 16:
                return rows
            vh = curl(su, cu)
            title = cat.title() + " / " + sub_label(nm)
            row = parse_page(vh, make, model, label, sub_label(nm), classify(cat + " " + nm), su, "mopar")
            if row:
                row["title"] = cat.title() + " / " + sub_label(nm)
                rows.append(row)
                leaves += 1
    return rows


def crawl_ss(make, model, label, model_url, brand_url):
    h = curl(model_url, brand_url)
    cats = [(sts(d).get("30") or "", u) for d, u in links(h) if stage(d) == "30"]
    picked = [(c, u) for c, u in cats if c and CAT_WANT.search(c)][:8]
    rows, leaves = [], 0
    for cat, cu in picked:
        ch = curl(cu, model_url)
        subs, seen = [], set()
        for d, su in links(ch):
            if stage(d) != "40":
                continue
            nm = sts(d).get("40") or ""
            if nm and nm not in seen:
                seen.add(nm)
                subs.append((nm, su))
        subs = [(nm, su) for nm, su in subs if SUB_WANT.search(nm)] or subs[:3]
        for nm, su in subs[:5]:
            if leaves >= 18:
                return rows
            vh = curl(su, cu)
            row = parse_page(vh, make, model, label, sub_label(nm), classify(cat + " " + nm), su, "ss")
            if row:
                rows.append(row)
                leaves += 1
    return rows


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def load_models():
    g = json.load(open(os.path.join(ROOT, "data", "generations.json")))["brands"]
    return {b["name"]: [m["name"] for m in b["models"].values()] for b in g.values()}


def match_site_model(models, text):
    n = norm(text)
    if not n:
        return None
    best = None
    for m in models:
        mn = norm(m)
        if len(mn) < 2:
            continue
        if n == mn or n.startswith(mn) or mn in n:
            if best is None or len(mn) > len(norm(best)):
                best = m
    return best


def main():
    smodels = load_models()
    jobs = []  # (kind, make, model_site, label, model_url, brand_url)

    # ---- Chrysler US/Mopar catalogue ----
    cbrand = "https://www.catcar.info/chrysler/?lang=en"
    h = curl(cbrand, "https://www.catcar.info/")
    for d, u in links(h):
        if stage(d) != "30":
            continue
        label = sts(d).get("30") or ""
        up = label.upper()
        if "JEEP" in up:
            make = "Jeep"
        elif "RAM" in up:
            make = "Ram"
        elif "FIAT" in up:
            make = "Fiat"
        elif "DODGE" in up:
            make = "Dodge"
        elif "CHRYSLER" in up or "TOWN & COUNTRY" in up or "TOWN &  COUNTRY" in up or "CARAVAN" in up:
            make = "Chrysler"
        else:
            continue
        if "CKD" in up or "MEXICO" in up or "BRAZIL" in up or "EGYPT" in up and "CHINA" in up:
            pass
        # Skip duplicate export/CKD builds, keep the main model entries.
        if any(x in up for x in ["(CHINA)", "(BRAZIL)", "(MEXICO)", "(EGYPT CKD)", "NEON 356", "(CANADA)"]):
            continue
        body = re.sub(r"^\d{4}\s+\S+\s+-\s+", "", label)
        body = re.sub(r"\([^)]*\)", " ", body)
        body = re.sub(r"\b(JEEP|RAM|FIAT|DODGE|CHRYSLER)\b", " ", body, flags=re.I)
        body = re.sub(r"\s+", " ", body).strip()
        site_model = None
        if make == "Ram":
            mnum = re.search(r"\b(1500|2500|3500)\b", body)
            if mnum:
                site_model = "Trucks " + mnum.group(1)
        elif make == "Jeep" and "COMPASS" in body.upper() and "PATRIOT" in body.upper():
            site_model = "Compass/Patriot"
        if not site_model:
            site_model = match_site_model(smodels.get(make, []), body)
        if not site_model:
            print("skip (no site model)", make, "|", label, "|", body, flush=True)
            continue
        jobs.append(("mopar", make, site_model, label, u, cbrand))

    # ---- SsangYong catalogue ----
    sbrand = "https://www.catcar.info/ssangyong/?lang=en"
    h = curl(sbrand, "https://www.catcar.info/")
    for d, u in links(h):
        if stage(d) != "20":
            continue
        label = sts(d).get("20") or ""
        site_model = match_site_model(smodels.get("SsangYong", []), label)
        if not site_model:
            print("skip (no site model) SsangYong |", label, flush=True)
            continue
        jobs.append(("ss", "SsangYong", site_model, label, u, sbrand))

    print("jobs", len(jobs), flush=True)
    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    todo = [j for j in jobs if (j[0] + "|" + j[2] + "|" + j[3]) not in done]

    def run(job):
        kind, make, model, label, url, brand_url = job
        if kind == "mopar":
            return crawl_mopar(make, model, label, url, brand_url)
        return crawl_ss(make, model, label, url, brand_url)

    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(run, j): j for j in todo}
        for f in as_completed(futs):
            j = futs[f]
            key = j[0] + "|" + j[2] + "|" + j[3]
            try:
                rows = f.result()
            except Exception as e:
                print("err", j[2], j[3], e, flush=True)
                rows = []
            out.extend(rows)
            done.add(key)
            json.dump(out, open(TMP, "w"), ensure_ascii=False, separators=(",", ":"))
            json.dump(sorted(done), open(DONE, "w"))
            print("done", j[1], j[2], "|", j[3][:40], "rows", len(rows), "total", len(out), flush=True)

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
    print("new diagrams", added, "total", len(existing), "makes", {k: by[k] for k in sorted(by) if k in ("Jeep", "Dodge", "Ram", "Chrysler", "Fiat", "SsangYong")}, flush=True)


if __name__ == "__main__":
    main()
