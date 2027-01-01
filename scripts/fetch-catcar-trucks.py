#!/usr/bin/env python3
"""Add lorry / HGV aftermarket part listings from the Catcar.info totalcatalog (aftermarket catalogue).
Trucks: DAF, MAN, Scania, Iveco, Renault Trucks, Mercedes-Benz Trucks, Volvo Trucks.
Output: data/catcar-extra-parts.json  (rows merged into data/oem-parts-extra by build-oem-parts-from-diagrams.mjs)
"""
import base64, html, json, os, re, subprocess, unicodedata, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "catcar-extra-parts.json")
TODAY = "2027-01-01"
BASE = "https://www.catcar.info/totalcatalog/?lang=en"

# brand in totalcatalog -> (site make name, [(model link text, display model name), ...])
TARGETS = [
    ("DAF", "DAF", [("XF 105", "XF"), ("CF 85", "CF"), ("LF 55", "LF")]),
    ("MAN", "MAN", [("TGX", "TGX"), ("TGS", "TGS"), ("TGM", "TGM")]),
    ("SCANIA", "Scania", [("P,G,R,T - series", "PGRT Series"), ("4 - series", "4-Series")]),
    ("IVECO", "Iveco", [("Stralis", "Stralis"), ("EuroCargo I-III", "EuroCargo"), ("DAILY IV Platform/Chassis", "Daily")]),
    ("RENAULT TRUCKS", "Renault Trucks", [("Premium 2", "Premium"), ("Magnum", "Magnum"), ("Kerax", "Kerax")]),
    ("MERCEDES-BENZ", "Mercedes-Benz Trucks", [("ACTROS MP4", "Actros"), ("ATEGO 2", "Atego"), ("AXOR 2", "Axor")]),
    ("VOLVO", "Volvo Trucks", [("FH", "FH"), ("FM", "FM"), ("FL", "FL")]),
]

GROUP_WANT = re.compile(r"brake|filter|oil|air|fuel|shock|suspension|clutch|battery|alternator|starter|water pump|radiator|exhaust|belt|steering", re.I)
CAT_RULES = [
    ("Brakes", r"brak|caliper|disc|pad|abs|lining|shoe|drum"),
    ("Service & Filters", r"filter|oil|air filter|fuel filter|wiper|spark|glow"),
    ("Suspension & Steering", r"suspens|shock|damper|steer|spring|bush|arm|joint|tie rod|track rod|ball"),
    ("Engine & Timing", r"engine|timing|belt|tensioner|gasket|turbo|pump|cool|water|thermostat|radiator|starter|alternator|clutch|injector|injection"),
    ("Electrical", r"electric|battery|alternator|starter|light|lamp|bulb|sensor|wire|fuse|switch|ignition|coil"),
    ("Transmission & Driveline", r"gearbox|transmission|drive|axle|prop|differential|gear|cardan"),
    ("Fuel & Exhaust", r"exhaust|silencer|catalyst|egr|dpf|fuel|tank|adblue"),
]


def classify(text):
    s = text.lower()
    for cat, pat in CAT_RULES:
        if re.search(cat_pat := pat, s):
            return cat
    return "Repair"


def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()


def dec(x):
    try:
        v = urllib.parse.unquote(x.split("l=")[1])
        v = v + "=" * (-len(v) % 4)
        return base64.b64decode(v).decode("utf8", "ignore")
    except Exception:
        return ""


def absu(x, ref=BASE):
    x = html.unescape(x).replace("http://", "https://").replace("&amp;", "&")
    if x.startswith("/"):
        x = "https://www.catcar.info" + x
    elif x.startswith("?"):
        x = ref.split("?")[0] + x
    if x.startswith("https://www.catcar.info//"):
        x = x.replace("https://www.catcar.info//", "https://www.catcar.info/")
    return x


def curl(url, referer=BASE):
    for _ in range(3):
        p = subprocess.run(["curl", "-sS", "--http1.1", "-m", "25", "-A", UA, "-e", referer, url], capture_output=True, text=True)
        if len(p.stdout) > 500:
            return p.stdout
    return ""


def anchors(h, ref):
    out = []
    for m in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)</a>', h):
        u = absu(m.group(1), ref)
        t = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", m.group(2)))).strip()
        out.append((t, u, dec(u)))
    return out


def site_row(make, model, name, pn, supplier, crit, cat, group, url):
    bits = []
    if supplier:
        bits.append("Aftermarket supplier part " + supplier + (" " + pn if pn else ""))
    if crit:
        bits.append(crit)
    bits.append("From Catcar.info totalcatalog aftermarket listings (" + group + ")")
    return {
        "make": make,
        "model": model,
        "engine": "",
        "year": "",
        "category": cat,
        "name": name[:140],
        "partNumber": pn,
        "note": ". ".join(bits)[:240] + ". Check the engine code, model year and VIN before you buy.",
        "source": "Catcar.info totalcatalog aftermarket catalogue",
        "sourceUrl": url,
        "checked": TODAY,
    }


def parse_leaf(h, make, model, group, cat, url):
    rows = []
    last_supplier = ""
    for tr in re.findall(r'<tr[^>]*>([\s\S]*?)</tr>', h):
        tds = [clean(x) for x in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
        if len(tds) >= 8:
            supplier, pn, name, crit = tds[0], tds[1], tds[2], tds[3]
            if supplier:
                last_supplier = supplier
        elif len(tds) == 7:
            supplier, pn, name, crit = last_supplier, tds[0], tds[1], tds[2]
        else:
            continue
        if not pn or not name or not re.search(r"\d", pn):
            continue
        if not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-/ ]{3,}$", pn):
            continue
        if len(name) < 2 or name.lower() in ("part name", "show article details"):
            continue
        rows.append(site_row(make, model, name, pn.strip(), supplier, crit, cat, group, url))
    return rows


def crawl_model(cat_brand, site_make, anchor_text, site_model):
    try:
        h = curl(BASE)
        brands = {}
        for t, u, d in anchors(h, BASE):
            if "brand_id" in d and t and "st=20" in u:
                brands[t] = u
        burl = brands.get(cat_brand)
        if not burl:
            return [], site_model, "no brand"
        bh = curl(burl, BASE)
        model_url = None
        for t, u, d in anchors(bh, burl):
            if "model_id" in d and t == anchor_text:
                model_url = u
                break
        if not model_url:
            return [], site_model, "no model link"
        mh = curl(model_url, burl)
        mdf = [u for t, u, d in anchors(mh, model_url) if "mdf_id" in d]
        if not mdf:
            return [], site_model, "no mdf link"
        gh = curl(mdf[0], model_url)
        spares = []
        seen = set()
        for t, u, d in anchors(gh, mdf[0]):
            if "spare_id" in d and t and t not in seen and GROUP_WANT.search(t):
                seen.add(t)
                spares.append((t, u))
        rows = []
        for gname, gu in spares[:4]:
            lh = curl(gu, mdf[0])
            cat = classify(gname)
            rows.extend(parse_leaf(lh, site_make, site_model, gname, cat, gu))
        return rows, site_model, "ok"
    except Exception as e:
        return [], site_model, "err " + str(e)


def main():
    jobs = []
    models = []
    for cat_brand, site_make, picks in TARGETS:
        for anchor_text, site_model in picks:
            jobs.append((cat_brand, site_make, anchor_text, site_model))
            models.append({"make": site_make, "model": site_model, "body": "Truck"})

    all_rows = []
    seen = set()
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(crawl_model, *j): j for j in jobs}
        for f in as_completed(futs):
            j = futs[f]
            rows, model, status = f.result()
            print(j[1], model, status, "rows", len(rows), flush=True)
            for r in rows:
                k = "|".join(str(x).upper() for x in (r["make"], r["model"], r["partNumber"], r["name"]))
                if k in seen:
                    continue
                seen.add(k)
                all_rows.append(r)

    all_rows.sort(key=lambda r: (r["make"], r["model"], r["category"], r["name"], r["partNumber"]))
    models = [m for m in models if any(r["make"] == m["make"] and r["model"] == m["model"] for r in all_rows)]
    data = {
        "meta": {
            "source": "Catcar.info totalcatalog aftermarket catalogue (aftermarket supplier part listings)",
            "sourceUrl": "https://www.catcar.info/totalcatalog/",
            "checked": TODAY,
            "makes": sorted({m["make"] for m in models}),
            "models": len(models),
            "rows": len(all_rows),
            "note": "Aftermarket supplier part numbers and part names for lorry/HGV models. These are not manufacturer OEM numbers. Check the part number, engine code and VIN with your supplier before you buy.",
        },
        "models": models,
        "rows": all_rows,
    }
    json.dump(data, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    by = {}
    for r in all_rows:
        by[r["make"]] = by.get(r["make"], 0) + 1
    print("wrote", OUT, "rows", len(all_rows), "models", len(models), "by make", by, flush=True)


if __name__ == "__main__":
    main()
