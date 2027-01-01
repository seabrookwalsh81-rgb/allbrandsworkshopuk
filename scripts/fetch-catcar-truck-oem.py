#!/usr/bin/env python3
"""Fetch Mercedes-Benz Truck-Europe OEM part numbers + diagrams from Catcar.info.
Site make: Mercedes-Benz Trucks. Models: Actros, Atego, Axor.
Output: data/truck-oem-parts.json (rows merged into data/oem-parts-extra by build-oem-parts-from-diagrams.mjs).
Polite crawl: one request at a time with pauses and retries. Catcar rate-limits bursts (HTTP 429).
"""
import base64, html, json, os, re, subprocess, time, urllib.parse

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "truck-oem-parts.json")
REF = "https://www.catcar.info/mercedes/?lang=en"
PAGE0 = "https://www.catcar.info/mercedes/?lang=en"
TODAY = "2027-01-01"
SLEEP = 3.0

# Mercedes truck model code prefix -> site model name (Mercedes-Benz Trucks)
MODEL_MAP = {
    "930": "Actros", "931": "Actros", "932": "Actros", "933": "Actros", "934": "Actros",
    "963": "Actros", "964": "Actros",
    "940": "Axor", "941": "Axor", "942": "Axor", "943": "Axor", "944": "Axor",
    "970": "Atego", "971": "Atego", "972": "Atego", "975": "Atego", "976": "Atego",
}
WANT_MODELS = [("970.235", "Atego"), ("963.002", "Actros"), ("940.163", "Axor"), ("934.012", "Actros")]
GROUP_WANT = re.compile(r"BRAKE|TRANSMISSION|EXHAUST SYSTEM|STEERING|RADIATOR|FUEL SYSTEM|SPRINGS AND SUSPENSION|ELECTRICAL", re.I)
SUB_WANT = re.compile(r"brake|disc|pad|caliper|filter|pump|radiator|shock|spring|steer|exhaust|silencer|alternator|starter|battery|lamp|light|injector|turbo|oil|fuel|clutch|cylinder|valve|hub|bearing", re.I)
MAX_GROUPS = 2
MAX_SUBS = 3
CAT_RULES = [
    ("Brakes", r"brak|caliper|disc|pad|abs|drum|air dryer|compressor"),
    ("Service & Filters", r"filter|oil|air filter|fuel filter|wiper"),
    ("Suspension & Steering", r"suspens|shock|damper|steer|spring|bush|arm|joint|tie rod|track rod|ball|hub|bearing"),
    ("Engine & Timing", r"engine|timing|belt|tensioner|gasket|turbo|pump|cool|water|thermostat|radiator|starter|alternator|clutch|injector|injection|cylinder|valve"),
    ("Electrical", r"electric|battery|alternator|starter|light|lamp|bulb|sensor|wire|fuse|switch|ignition|coil|instrument"),
    ("Transmission & Driveline", r"gearbox|transmission|drive|axle|prop|differential|gear|cardan|propeller"),
    ("Fuel & Exhaust", r"exhaust|silencer|catalyst|egr|dpf|fuel|tank|adblue|pipe|muffler"),
]


def classify(text):
    s = (text or "").lower()
    for cat, pat in CAT_RULES:
        if re.search(pat, s):
            return cat
    return "Repair"


def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()


def dec(l):
    try:
        x = urllib.parse.unquote(l.split("l=")[1])
        x = x + "=" * (-len(x) % 4)
        return base64.b64decode(x).decode("utf8", "ignore")
    except Exception:
        return ""


def absu(x, ref=PAGE0):
    x = html.unescape(x).replace("http://", "https://")
    if x.startswith("/"):
        x = "https://www.catcar.info" + x
    elif x.startswith("?"):
        x = ref.split("?")[0] + x
    return x


def fetch(url, referer=REF):
    for a in range(6):
        p = subprocess.run(["curl", "-sS", "--http1.1", "-m", "35", "-A", UA, "-e", referer, "-o", "/tmp/cattruck.html", "-w", "%{http_code} %{size_download}", url], capture_output=True, text=True)
        out = p.stdout.strip()
        if out.startswith("200"):
            try:
                h = open("/tmp/cattruck.html", encoding="utf8", errors="ignore").read()
                if len(h) > 1000:
                    return h
            except Exception:
                pass
        time.sleep(12 * (a + 1))
    return ""


def anchors(h, ref=REF):
    out = []
    for m in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)</a>', h):
        u = absu(m.group(1), ref)
        t = clean(m.group(2))
        if "l=" in u:
            out.append((t, u, dec(u)))
    return out


def parse_parts(h, model, group, subgroup, url):
    m = re.search(r'<img[^>]+src="(https?://ci\.catcar\.info/[^"]+)"', h)
    img = m.group(1).replace("http://", "https://") if m else ""
    rows = []
    seen = set()
    for tr in re.findall(r'<tr[^>]*>([\s\S]*?)</tr>', h):
        tds = [clean(x) for x in re.findall(r'<t[dh][^>]*>([\s\S]*?)</t[dh]>', tr)]
        if len(tds) < 4:
            continue
        code, pn, name = tds[0], tds[1], tds[2]
        if not pn or pn in ("----", "-") or not re.search(r"\d", pn) or len(pn) > 40:
            continue
        if not name or len(name) < 2:
            continue
        key = (pn.upper(), name.upper()[:60])
        if key in seen:
            continue
        seen.add(key)
        nm = re.sub(r"\s*Replaced by\s+A\s+\d+.*$", "", name).strip()
        nm = re.sub(r"\s*Footnotes:\s*Array.*$", "", nm).strip()
        note = f"OEM part number from the Mercedes-Benz Truck-Europe parts catalogue ({group} / {subgroup})."
        if img:
            note += " Diagram: " + img + "."
        note += " Check the engine code, model year and VIN before you buy."
        rows.append({
            "make": "Mercedes-Benz Trucks", "model": model, "engine": "", "year": "",
            "category": classify(group + " " + subgroup + " " + nm),
            "name": nm[:140], "partNumber": pn, "note": note[:300],
            "source": "Catcar.info Mercedes-Benz Truck-Europe catalogue",
            "sourceUrl": url, "checked": TODAY,
        })
    return rows, img


def save(rows, models, pairs):
    rows.sort(key=lambda r: (r["make"], r["model"], r["category"], r["name"], r["partNumber"]))
    data = {
        "meta": {
            "source": "Catcar.info Mercedes-Benz Truck-Europe OEM parts catalogue",
            "sourceUrl": PAGE0,
            "checked": TODAY,
            "models": sorted(set(models)),
            "rows": len(rows),
            "pairs": pairs,
            "note": "OEM part numbers and diagram links for Mercedes-Benz Actros, Atego and Axor lorries. Check the engine code, model year and VIN before you buy.",
        },
        "models": [{"make": "Mercedes-Benz Trucks", "model": m, "body": "Truck"} for m in sorted(set(models))],
        "rows": rows,
    }
    json.dump(data, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))


def main():
    all_rows, models, seen = [], [], set()
    pairs = []

    def add(rows, model):
        for r in rows:
            k = (r["model"], r["partNumber"].upper(), r["name"].upper()[:60])
            if k in seen:
                continue
            seen.add(k)
            all_rows.append(r)
        if model not in models:
            models.append(model)

    h0 = fetch(PAGE0)
    truck = None
    for t, u, d in anchors(h0):
        if "class==4||country==1" in d and "st==20" in d:
            truck = u
            break
    if not truck:
        print("Truck-Europe link not found")
        return
    time.sleep(SLEEP)
    ht = fetch(truck)
    models_found = {}
    for t, u, d in anchors(ht, truck):
        mm = re.search(r'"50":"(\d{3}\.\d{3})', d)
        if mm and "st==50" in d:
            models_found.setdefault(mm.group(1), u)
    print("model links found", len(models_found), flush=True)

    for code, model in WANT_MODELS:
        url = models_found.get(code)
        if not url:
            print("skip model (no link)", code, flush=True)
            continue
        print("model", code, model, flush=True)
        time.sleep(SLEEP)
        hm = fetch(url, truck)
        groups = [(t, u) for t, u, d in anchors(hm, url) if "st==60" in d and GROUP_WANT.search(t)]
        seen_g = set()
        groups = [g for g in groups if not (g[0] in seen_g or seen_g.add(g[0]))][:MAX_GROUPS]
        for gt, gu in groups:
            print("  group", gt[:50], flush=True)
            time.sleep(SLEEP)
            hg = fetch(gu, url)
            subs = [(t, u) for t, u, d in anchors(hg, gu) if "st==70" in d and SUB_WANT.search(t)]
            seen_s = set()
            subs = [s for s in subs if not (s[0] in seen_s or seen_s.add(s[0]))][:MAX_SUBS]
            for st_, su in subs:
                time.sleep(SLEEP)
                hl = fetch(su, gu)
                rows, img = parse_parts(hl, model, gt, st_, su)
                add(rows, model)
                pairs.append({"model": model, "group": gt, "sub": st_, "rows": len(rows), "img": img})
                print("    sub", st_[:45], "rows", len(rows), "total", len(all_rows), flush=True)
                save(all_rows, models + [model], pairs)
    save(all_rows, models, pairs)
    by = {}
    for r in all_rows:
        by[r["model"]] = by.get(r["model"], 0) + 1
    print("wrote", OUT, "rows", len(all_rows), "by model", by, flush=True)


if __name__ == "__main__":
    main()
