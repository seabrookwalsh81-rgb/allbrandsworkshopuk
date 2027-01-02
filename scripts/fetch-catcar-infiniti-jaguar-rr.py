#!/usr/bin/env python3
"""Add Infiniti, Jaguar and Rolls-Royce OEM diagrams from Catcar.info public catalogues.

- Infiniti: /nissan/ catalogue, Infiniti markets (Europe LHD, USA, Canada)
- Jaguar: /jaguar/ catalogue (AJAX pages)
- Rolls-Royce: /bmw/ catalogue, Rolls-Royce marque

Same output shape as data/oem-diagrams.json. Diagram image links and part numbers only.
Resumable: progress is kept in /tmp/catcar_ijr_rows.json and /tmp/catcar_ijr_done.json.
Usage: python3 scripts/fetch-catcar-infiniti-jaguar-rr.py [inf|jag|rr ...]
       CC_MAX_MODELS=2 for a short test run.
"""
import base64, html, json, os, re, subprocess, sys, unicodedata, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
TMP = "/tmp/catcar_ijr_rows.json"
DONE = "/tmp/catcar_ijr_done.json"
TODAY = "2027-01-01"
SOURCE = "Catcar.info aftermarket catalogue (OEM parts diagrams)"
MAX_MODELS = int(os.environ.get("CC_MAX_MODELS") or "0")
WORKERS = int(os.environ.get("CC_WORKERS") or "5")

CAT_RULES = [
    ("Service & Filters", r"filter|oil change|service|spark plug|glow plug|wiper|air cleaner|aircleaner|emission"),
    ("Brakes", r"brak|caliper|calliper|disc|pad|abs|handbrake"),
    ("Engine & Timing", r"timing|chain|belt|tensioner|camshaft|engine|turbo|supercharg|intercooler|cylinder|head gasket|crankshaft|piston|injection|injector|gasket|starter|alternator|ignition|clutch|oil pan|oil cooler|crank"),
    ("Cooling & HVAC", r"cool|radiator|heater|air con|hvac|water pump|ventilat|blower|evaporat|condens"),
    ("Transmission & Driveline", r"gearbox|transmission|clutch|driveshaft|drive shaft|axle|differential|propell|power train|four wheel|front wheel|transfer"),
    ("Suspension & Steering", r"suspens|steer|shock|damper|wishbone|track rod|hub|bearing|anti roll|spring|cradle|stabilizer|knuckle"),
    ("Electrical", r"electric|wire|wiring|light|lamp|battery|fuse|sensor|horn|radio|instrument|starter|alternator|harness|connector"),
    ("Fuel & Exhaust", r"fuel|exhaust|catalyst|silencer|tank|carburettor|egr"),
]
GROUP_ORDER = {
    "inf": ["ENGINE MECHANICAL", "ENGINE ELECTRICAL", "FUEL & ENGINE CONTROL", "EXHAUST & COOLING",
            "POWER TRAIN", "AXLE & SUSPENSION", "BRAKE", "STEERING"],
    "rr": ["engine", "electrical", "fuel", "radiator", "exhaust", "transmission", "drive shaft", "axle",
           "steering", "brake", "wheel", "suspension"],
}
JAG_PRIORITY = [
    r"brake disc|brake pad|front brake|rear brake|brake system",
    r"oil filter|air cleaner|air filter|filter",
    r"timing|gasket|cylinder|piston|camshaft|crankshaft|turbo|supercharg|intercooler|injector|spark plug|ignition|engine mount|engine",
    r"suspens|shock|damper|spring|wishbone|hub|bearing|steering|track rod|anti roll",
    r"clutch|transmission|gearbox|axle|drive",
    r"alternator|starter|battery",
    r"radiator|cooling|water pump|thermostat|condenser|air conditioning|heater",
    r"fuel|exhaust|catal|silencer",
]


def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()


def classify(text):
    s = text.lower()
    for cat, pat in CAT_RULES:
        if re.search(pat, s):
            return cat
    return "Repair"


def dec_std(x):
    try:
        v = urllib.parse.unquote(x.split("&l=")[1].replace("&amp;", ""))
        v = v + "=" * (-len(v) % 4)
        return base64.b64decode(v).decode("utf8", "ignore")
    except Exception:
        return ""


def dec_plan(x):
    v = urllib.parse.unquote(x)
    v = v + "=" * (-len(v) % 4)
    try:
        return base64.b64decode(v).decode("utf8", "ignore")
    except Exception:
        return ""


def curl(url, referer="https://www.catcar.info/"):
    for _ in range(3):
        p = subprocess.run(["curl", "-sS", "--http1.1", "-m", "25", "-A", UA, "-e", referer, url],
                           capture_output=True, text=True)
        if len(p.stdout) > 400:
            return p.stdout
    return ""


def links(h):
    out = []
    for x in re.findall(r'href="([^"]*catcar\.info/[^"]*&l=[^"]+)"', h):
        u = x.replace("http://", "https://").replace("&amp;", "&")
        d = dec_std(u)
        if d and u not in [z[1] for z in out]:
            out.append((d, u))
    return out


def plan_tokens(h):
    return re.findall(r"HM\.set\('([^']+)'\)", h)


def sts(d):
    try:
        return json.loads(re.search(r"sts==(\{.*?\})", d).group(1))
    except Exception:
        return {}


def stage(d):
    m = re.search(r"st={1,2}(\d+)", d.replace(" ", ""))
    return m.group(1) if m else ""


def img_wrapper(h):
    m = re.search(r'<div class="img_wrapper">[\s\S]{0,600}?<img[^>]+src="([^"]+)"', h)
    if not m:
        return ""
    img = html.unescape(m.group(1)).replace("http://", "https://")
    if img.startswith("//"):
        img = "https:" + img
    if "ajax-loader" in img or not img.startswith("http"):
        return ""
    return img


def year_pair(d):
    ys = re.search(r"start==(\d{4})", d)
    ye = re.search(r"end==(\d{4})", d)
    out = {}
    if ys and 1980 <= int(ys.group(1)) <= 2035:
        out["ys"] = int(ys.group(1))
    if ye and 1980 <= int(ye.group(1)) <= 2035:
        out["ye"] = int(ye.group(1))
    return out


def make_row(make, model, series, variant, title, cat, img, src_url, parts, years):
    if not img or not parts:
        return None
    row = {"make": make, "model": model, "series": series, "variant": variant, "title": title,
           "category": cat, "diagramUrl": img, "sourceUrl": src_url, "parts": parts[:60],
           "source": SOURCE, "checked": TODAY}
    row.update(years or {})
    return row


# ---------------------------------------------------------------- Infiniti
INF_MODEL_MAP = {
    "G35/37/25 SEDAN": "G",
    "G37 CONVERTIBLE": "G",
    "G37 COUPE": "G",
    "Q60/G CONVERTIB": "Q60",
    "Q60/G COUPE": "Q60",
    "Q40/G SEDAN": "Q40",
    "Q50": "Q50",
    "Q30/QX30": "QX30",
    "QX30": "QX30",
    "Q70/M": "Q70",
    "Q70/M HYBRID": "Q70",
    "QX50/EX": "EX / QX50",
    "QX60 HYBIRD": "JX / QX60",
    "QX60 HYBRID": "JX / QX60",
    "QX60/JX": "JX / QX60",
    "QX70/FX": "FX / QX70",
    "QX80/QX56": "QX56 / QX80",
    "INFINITI QX56": "QX",
    "INFINITI QX4": "QX",
    "INFINITI G20": "G20",
    "INFINITI G35": "G35",
    "INFINITI I30": "I",
    "INFINITII30/I35": "I",
    "INFINITI J30": "J",
    "INFINITI M30": "M",
    "INFINITI M35/45": "M",
    "INFINITI M45": "M",
    "INFINITI Q45": "Q",
    "INFINITIFX45/35": "FX",
}


def inf_model_name(label):
    base = re.sub(r"\s*\([^)]*\)", "", label).strip().upper()
    return INF_MODEL_MAP.get(base)


def parse_inf_leaf(h, make, model, series, variant, title, cat, src_url, years):
    img = img_wrapper(h)
    parts, seen = [], set()
    for code, tr in re.findall(r'<tr[^>]*name="([^"]*)"[^>]*>([\s\S]*?)</tr>', h):
        tds = [clean(t) for t in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
        if len(tds) < 4:
            continue
        pn, name = tds[1], tds[2]
        if not pn or not name or not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-/]{3,}$", pn) or not re.search(r"\d", pn):
            continue
        note = tds[3] if len(tds) > 3 else ""
        alt = tds[4] if len(tds) > 4 else ""
        qty = tds[5] if len(tds) > 5 else ""
        comment = note + ((" · alt " + alt) if alt else "")
        k = (pn, name)
        if k in seen:
            continue
        seen.add(k)
        parts.append({"code": code, "name": name[:140], "partNumber": pn, "comment": comment[:160], "qty": qty})
    return make_row(make, model, series, variant, title, cat, img, src_url, parts, years)


def crawl_inf_model(job):
    label, model_url, market_url, market = job
    site_model = inf_model_name(label)
    if not site_model:
        return []
    rows = []
    hm = curl(model_url, market_url)
    groups = []
    for d, u in links(hm):
        if stage(d) != "40":
            continue
        g = (sts(d).get("40") or "").strip()
        if g and g not in [x[0] for x in groups]:
            groups.append((g, u))
    order = GROUP_ORDER["inf"]

    def gkey(item):
        up = item[0].upper()
        for i, o in enumerate(order):
            if o in up:
                return i
        return 99
    groups = sorted([g for g in groups if gkey(g) < 99], key=gkey)[:6]
    for gname, gurl in groups:
        if len(rows) >= 12:
            break
        hg = curl(gurl, model_url)
        diags, seen_t = [], set()
        for d, u in links(hg):
            if stage(d) != "70":
                continue
            t = (sts(d).get("70") or "").strip()
            if t and t not in seen_t:
                seen_t.add(t)
                diags.append((t, u))
        for title, du in diags[:2]:
            hp = curl(du, gurl)
            full = gname + " / " + title
            row = parse_inf_leaf(hp, "Infiniti", site_model, label, market, full,
                                 classify(full), du, year_pair(decode_url(du)))
            if row:
                rows.append(row)
        if not diags:
            # Some leaf pages are the group page itself.
            row = parse_inf_leaf(hg, "Infiniti", site_model, label, market, gname,
                                 classify(gname), gurl, year_pair(decode_url(gurl)))
            if row:
                rows.append(row)
    return rows


def decode_url(u):
    try:
        return dec_std(u)
    except Exception:
        return ""


def jobs_inf():
    BU = "https://www.catcar.info/nissan/?lang=en"
    h = curl(BU)
    jobs, seen_labels = [], set()
    markets = []
    for d, u in links(h):
        if stage(d) == "20":
            nm = sts(d).get("20") or ""
            if nm in ("Infiniti (Europe LHD)", "Infiniti (USA)", "Infiniti (Canada)"):
                markets.append((nm, u))
    prio = {"Infiniti (Europe LHD)": 0, "Infiniti (USA)": 1, "Infiniti (Canada)": 2}
    markets.sort(key=lambda x: prio.get(x[0], 9))
    for market, mu in markets:
        hm = curl(mu, BU)
        for d, u in links(hm):
            if stage(d) != "30":
                continue
            label = sts(d).get("30") or ""
            if not label or label in seen_labels:
                continue
            if not inf_model_name(label):
                print("skip (no site model) Infiniti |", label, flush=True)
                continue
            seen_labels.add(label)
            jobs.append(("inf|" + label, (label, u, mu, market)))
    return jobs


# ---------------------------------------------------------------- Rolls-Royce
RR_MODEL_MAP = {
    "Phantom": "Phantom",
    "Ghost": "Ghost",
    "Wraith": "Wraith",
    "Dawn": "Dawn",
}


def rr_model_name(label):
    for k, v in RR_MODEL_MAP.items():
        if label.startswith(k):
            return v
    return None


def parse_rr_leaf(h, make, model, series, variant, title, cat, src_url):
    img = img_wrapper(h)
    parts, seen = [], set()
    for code, tr in re.findall(r'<tr[^>]*name="([^"]*)"[^>]*>([\s\S]*?)</tr>', h):
        tds = [clean(t) for t in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
        if len(tds) < 6:
            continue
        name = tds[1]
        pn = tds[5]
        if not pn or not name or not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-/ ]{3,}$", pn) or not re.search(r"\d", pn):
            continue
        bits = []
        if len(tds) > 2 and tds[2] and tds[2] != "-":
            bits.append(tds[2])
        if len(tds) > 3 and tds[3] and tds[3] != "-":
            bits.append(tds[3])
        qty = tds[4] if len(tds) > 4 else ""
        k = (pn, name)
        if k in seen:
            continue
        seen.add(k)
        parts.append({"code": code, "name": name[:140], "partNumber": pn, "comment": " · ".join(bits)[:160], "qty": qty})
    return make_row(make, model, series, variant, title, cat, img, src_url, parts, {})


def crawl_rr_model(job):
    label, model_url, marque_url = job
    site_model = rr_model_name(label)
    if not site_model:
        return []
    hm = curl(model_url, marque_url)
    variants = []
    for d, u in links(hm):
        if stage(d) == "40":
            v = (sts(d).get("40") or "").strip()
            if v and v not in [x[0] for x in variants]:
                variants.append((v, u))
    if not variants:
        return []
    vname, vurl = variants[0]
    hv = curl(vurl, model_url)
    markets = [(sts(d).get("50") or "", u) for d, u in links(hv) if stage(d) == "50"]
    if not markets:
        return []
    markets.sort(key=lambda x: 0 if x[0] == "ECE" else 1)
    mname, murl = markets[0]
    hmk = curl(murl, vurl)
    groups, seen_g = [], set()
    for d, u in links(hmk):
        if stage(d) != "60":
            continue
        g = (sts(d).get("60") or "").strip()
        gname = re.sub(r"^\d+\s+", "", g)
        if not gname or gname in seen_g:
            continue
        if not re.search(r"engine|electrical|fuel|radiator|exhaust|transmission|drive shaft|axle|steering|brake|wheel|suspension|heating|air conditioning", gname, re.I):
            continue
        seen_g.add(gname)
        groups.append((gname, u))
    order = GROUP_ORDER["rr"]

    def gkey(item):
        low = item[0].lower()
        for i, o in enumerate(order):
            if o in low:
                return i
        return 99
    groups = sorted(groups, key=gkey)[:7]
    rows = []
    variant_label = (vname + " " + mname).strip()
    for gname, gurl in groups:
        if len(rows) >= 10:
            break
        hg = curl(gurl, murl)
        diags, seen_t = [], set()
        for d, u in links(hg):
            if stage(d) != "70":
                continue
            t = (sts(d).get("70") or "").strip()
            if t and t not in seen_t:
                seen_t.add(t)
                diags.append((t, u))
        for title, du in diags[:2]:
            hp = curl(du, gurl)
            full = gname + " / " + title
            row = parse_rr_leaf(hp, "Rolls-Royce", site_model, label, variant_label, full,
                                classify(full), du)
            if row:
                rows.append(row)
    return rows


def jobs_rr():
    BU = "https://www.catcar.info/bmw/?lang=en"
    h = curl(BU)
    marque = None
    for d, u in links(h):
        if stage(d) == "20" and (sts(d).get("20") or "") == "Rolls-Royce":
            marque = u
            break
    if not marque:
        print("no Rolls-Royce marque", flush=True)
        return []
    hm = curl(marque, BU)
    jobs, seen = [], set()
    for d, u in links(hm):
        if stage(d) != "30":
            continue
        label = (sts(d).get("30") or "").strip()
        if not label or label in seen:
            continue
        if not rr_model_name(label):
            print("skip (no site model) Rolls-Royce |", label, flush=True)
            continue
        seen.add(label)
        jobs.append(("rr|" + label, (label, u, marque)))
    return jobs


# ---------------------------------------------------------------- Jaguar
JAG_MODEL_MAP = {
    "ALL NEW XF": "XF",
    "XF Range": "XF",
    "F-Pace": "F-Pace",
    "F-TYPE": "F-Type",
    "Jaguar XK8 Coupe/Convertible": "XK",
    "XK Range (From (V) B00379)": "XK",
    "S-TYPE": "S-Type",
    "X-TYPE": "X-Type",
    "XE Range": "XE",
    "XJ Range (From (V) G00442 to (V) H32732)": "XJ",
    "XJ Range (From (V) V00001)": "XJ",
    "XJ Series (From (V)812317 to (V)F59525 (X308)": "XJ",
    "XJ Series From (V)720125 to (V) 812255 (X300)": "XJ",
    "XJ6 & XJ12 (XJ40)": "XJ",
    "XJS Sports Coupe/Convertible": "XJ",
}
JAG_REF = "https://www.catcar.info/jaguar/?lang=en"


def jag_get(tok):
    url = "https://www.catcar.info/jaguar/?fromchanged=true&lang=en&l=" + urllib.parse.quote(tok)
    return curl(url, JAG_REF)


def tk_dec(tok):
    return dec_plan(tok)


def jag_src_url(tok):
    return "https://www.catcar.info/jaguar/?fromchanged=true&lang=en&l=" + tok


def parse_jag_leaf(h, model, series, variant, title, cat, src_url):
    img = ""
    for x in re.findall(r'<img[^>]+src="([^"]+)"', h):
        if "ci.catcar.info" in x and "/models/" not in x and "logo" not in x:
            img = html.unescape(x).replace("http://", "https://")
            break
    parts, seen = [], set()
    for tr in re.findall(r"<tr[^>]*>([\s\S]*?)</tr>", h):
        tds = [clean(t) for t in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
        if len(tds) < 4:
            continue
        code, pn, name = tds[0], tds[1], tds[2]
        if not pn or not name or not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-/]{3,}$", pn) or not re.search(r"\d", pn):
            continue
        note = tds[3] if len(tds) > 3 else ""
        qty = tds[4] if len(tds) > 4 else ""
        k = (pn, name)
        if k in seen:
            continue
        seen.add(k)
        parts.append({"code": code, "name": name[:140], "partNumber": pn, "comment": note[:160], "qty": qty})
    return make_row("Jaguar", model, series, variant, title, cat, img, src_url, parts, {})


def crawl_jag_model(job):
    label, model_tok = job
    site_model = JAG_MODEL_MAP.get(label)
    if not site_model:
        return []
    f_model = jag_get(model_tok)
    variants = [t for t in plan_tokens(f_model) if stage(tk_dec(t)) == "30"]
    if not variants:
        return []
    rows, seen_sub = [], set()
    for vtok in variants[:2]:
        vlabel = (sts(tk_dec(vtok)).get("30") or "").strip()
        f_var = jag_get(vtok)
        subs, seen = [], set()
        for t in plan_tokens(f_var):
            d = tk_dec(t)
            if stage(d) != "40":
                continue
            g = (sts(d).get("40") or "").strip()
            if not g or g in seen:
                continue
            seen.add(g)
            subs.append((g, t))
        picked, used_buckets = [], set()
        for i, pat in enumerate(JAG_PRIORITY):
            for g, t in subs:
                if g in used_buckets:
                    continue
                if re.search(pat, g, re.I):
                    picked.append((i, g, t))
                    used_buckets.add(g)
                    break
        picked = picked[:6]
        for _i, gname, st40_tok in picked:
            if len(rows) >= 14:
                break
            f_sub = jag_get(st40_tok)
            leaves = [t for t in plan_tokens(f_sub) if stage(tk_dec(t)) == "50"]
            if not leaves:
                # The subgroup page itself may be a leaf with a parts table.
                row = parse_jag_leaf(f_sub, site_model, label, vlabel, gname, classify(gname),
                                     jag_src_url(st40_tok))
                if row:
                    rows.append(row)
                continue
            for ltok in leaves[:2]:
                title = (sts(tk_dec(ltok)).get("50") or "").strip()
                full = gname + " / " + title if title and title != gname else gname
                f_leaf = jag_get(ltok)
                row = parse_jag_leaf(f_leaf, site_model, label, vlabel, full, classify(full),
                                     jag_src_url(ltok))
                if row:
                    rows.append(row)
    return rows


def jobs_jag():
    base = curl("https://www.catcar.info/jaguar/?fromchanged=true&lang=en", JAG_REF)
    jobs, seen = [], set()
    for t in plan_tokens(base):
        d = tk_dec(t)
        if stage(d) != "20":
            continue
        label = (sts(d).get("20") or "").strip()
        if not label or label in seen:
            continue
        if label not in JAG_MODEL_MAP:
            print("skip (no site model) Jaguar |", label, flush=True)
            continue
        seen.add(label)
        jobs.append(("jag|" + label, (label, t)))
    return jobs


# ---------------------------------------------------------------- main
def main():
    want = [a for a in sys.argv[1:] if a in ("inf", "jag", "rr")] or ["inf", "jag", "rr"]
    jobs = []
    if "inf" in want:
        jobs += jobs_inf()
    if "jag" in want:
        jobs += jobs_jag()
    if "rr" in want:
        jobs += jobs_rr()
    if MAX_MODELS:
        jobs = jobs[:MAX_MODELS]
    print("jobs", len(jobs), [j[0] for j in jobs], flush=True)

    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    todo = [j for j in jobs if j[0] not in done]
    print("todo", len(todo), "done", len(done), flush=True)

    def run(job):
        kind = job[0].split("|")[0]
        if kind == "inf":
            return crawl_inf_model(job[1])
        if kind == "rr":
            return crawl_rr_model(job[1])
        return crawl_jag_model(job[1])

    if todo:
        with ThreadPoolExecutor(max_workers=WORKERS) as ex:
            futs = {ex.submit(run, j): j for j in todo}
            for f in as_completed(futs):
                j = futs[f]
                try:
                    rows = f.result()
                except Exception as e:
                    print("err", j[0], repr(e), flush=True)
                    rows = []
                out.extend(rows)
                done.add(j[0])
                json.dump(out, open(TMP, "w"), ensure_ascii=False, separators=(",", ":"))
                json.dump(sorted(done), open(DONE, "w"))
                print("done", j[0], "rows", len(rows), "total", len(out), flush=True)

    if "--no-merge" in sys.argv:
        print("skip merge; rows in", TMP, len(out), flush=True)
        return
    existing = json.load(open(OUT)) if os.path.exists(OUT) else []
    seen = set((r.get("make", ""), r.get("model", ""), r.get("diagramUrl") or r.get("sourceUrl") or "") for r in existing)
    added = 0
    for r in out:
        k = (r.get("make", ""), r.get("model", ""), r.get("diagramUrl") or r.get("sourceUrl") or "")
        if k in seen:
            continue
        seen.add(k)
        existing.append(r)
        added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    by = {}
    for r in existing:
        by[r.get("make")] = by.get(r.get("make"), 0) + 1
    print("new diagrams", added, "total", len(existing),
          "infiniti", by.get("Infiniti", 0), "jaguar", by.get("Jaguar", 0),
          "rolls-royce", by.get("Rolls-Royce", 0), flush=True)


if __name__ == "__main__":
    main()
