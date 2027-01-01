#!/usr/bin/env python3
"""Fix OEM diagram categories and add year range fields for filtering.
- Reclassifies every row from its title, series, variant and part names.
- Adds ys / ye (model year range) where the row has clear year data.
- Reads Subaru catalogue series year ranges from Catcar model links.
"""
import base64, json, os, re, subprocess, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

# Scoring rules: (category, weight, regex). Order is tie-break priority.
RULES = [
    ("Service & Filters", [
        r"\boil filter\b", r"\bair filter\b", r"\bfuel filter\b", r"\bcabin filter\b", r"\bpollen filter\b",
        r"\boil change\b", r"\bservice kit\b", r"\bwiper blade\b", r"\bwiper arm\b", r"\bglow plug\b", r"\bspark plug\b",
        r"\bservice and repair\b", r"\bmaintenance\b", r"\bservice parts\b",
    ]),
    ("Brakes", [
        r"\bbrak", r"\bcaliper\b", r"\bbrake disc\b", r"\bbrake pad\b", r"\bhandbrake\b", r"\bparking brake\b",
        r"\babs\b", r"\bwheel cylinder\b", r"\bbrake servo\b", r"\bvacuum pump\b",
    ]),
    ("Suspension & Steering", [
        r"\bsuspens", r"\bshock absorber\b", r"\bstrut\b", r"\bcoil spring\b", r"\bcontrol arm\b", r"\bwishbone\b",
        r"\bball joint\b", r"\btrack rod\b", r"\btie rod\b", r"\bsteering rack\b", r"\bsteering gear\b", r"\bsteering column\b",
        r"\banti.roll\b", r"\bstabilizer\b", r"\bstabiliser\b", r"\bdrop link\b", r"\bwheel bearing\b", r"\bwheel hub\b",
        r"\bhub bearing\b", r"\bhub carrier\b", r"\bknuckle\b", r"\bsubframe\b", r"\btrailing arm\b", r"\bradius arm\b",
        r"\bsuspension arm\b", r"\bspring strut\b", r"\bdamper\b",
    ]),
    ("Transmission & Driveline", [
        r"\btransmission\b", r"\bgearbox\b", r"\bgear box\b", r"\bclutch\b", r"\bdifferential\b", r"\bpropell?er\b",
        r"\bdrive ?shaft\b", r"\bdriveshaft\b", r"\bhalf ?shaft\b", r"\bcv joint\b", r"\btransfer case\b", r"\btransfer box\b",
        r"\bhaldex\b", r"\bgearshift\b", r"\bgear shift\b", r"\bgear lever\b", r"\bgear selector\b", r"\bshift fork\b",
        r"\bshift cable\b", r"\bmechatronic\b", r"\bvalve body\b", r"\btorque converter\b", r"\bflywheel\b",
        r"\bdrive axle\b", r"\brear axle\b", r"\bfront axle\b", r"\baxle shaft\b", r"\b4wd\b", r"\bawd\b",
    ]),
    ("Cooling & HVAC", [
        r"\bradiator\b", r"\bcoolant\b", r"\bthermostat\b", r"\bwater pump\b", r"\bexpansion tank\b", r"\bheater\b",
        r"\bblower\b", r"\bair con\b", r"\baircon\b", r"\ba/c\b", r"\bcondenser\b", r"\bevaporator\b", r"\bcompressor\b",
        r"\brefrigerant\b", r"\bclimate control\b", r"\bcooling fan\b", r"\bradiator fan\b", r"\bintercooler\b",
        r"\bheating\b", r"\bventilation\b", r"\bdefroster\b",
    ]),
    ("Electrical", [
        r"\bwiring\b", r"\bharness\b", r"\bloom\b", r"\bbattery\b", r"\balternator\b", r"\bstarter\b", r"\bfuse\b",
        r"\brelay\b", r"\bheadlamp\b", r"\bheadlight\b", r"\btail ?light\b", r"\btail ?lamp\b", r"\blamp\b", r"\blight\b",
        r"\bbulb\b", r"\bswitch\b", r"\bsensor\b", r"\bignition coil\b", r"\bcontrol module\b", r"\becu\b",
        r"\bradio\b", r"\bspeaker\b", r"\bhorn\b", r"\binstrument\b", r"\bgauge\b", r"\bspeedometer\b", r"\bwiper motor\b",
        r"\bwasher pump\b", r"\bwire\b", r"\bcable\b", r"\bplug\b", r"\bsocket\b", r"\bfog lamp\b", r"\bfog light\b",
        r"\bstop lamp\b", r"\bnumber plate light\b", r"\bglow plug relay\b", r"\bcentral electric\b",
    ]),
    ("Fuel & Exhaust", [
        r"\bfuel\b", r"\binjector\b", r"\binjection\b", r"\bexhaust\b", r"\bcatalyst\b", r"\bcatalytic\b", r"\bmuffler\b",
        r"\bsilencer\b", r"\btdpf\b", r"\bdpf\b", r"\bparticulate\b", r"\badblue\b", r"\bscr\b", r"\begr\b",
        r"\blambda\b", r"\boxygen sensor\b", r"\btailpipe\b", r"\bthrottle\b", r"\bintake manifold\b", r"\bcarburett?or\b",
        r"\bcarburetor\b", r"\bfuel rail\b", r"\bfuel tank\b", r"\bfuel pump\b", r"\bfiller neck\b",
    ]),
    ("Engine & Timing", [
        r"\bengine\b", r"\btiming\b", r"\bbelt\b", r"\bchain\b", r"\bcamshaft\b", r"\bcrankshaft\b", r"\bpiston\b",
        r"\bcylinder\b", r"\bcylinder head\b", r"\bgasket\b", r"\bvalve\b", r"\bturbo\b", r"\bturbocharger\b",
        r"\boil pump\b", r"\boil pan\b", r"\bsump\b", r"\boil cooler\b", r"\bengine block\b", r"\bconnecting rod\b",
        r"\bflywheel\b", r"\bair intake\b", r"\bair cleaner\b", r"\bintake\b", r"\bcrank\b", r"\bexhaust manifold\b",
        r"\bpulley\b", r"\btensioner\b", r"\bengine mounting\b", r"\bvalve cover\b", r"\brocker\b", r"\bhead cover\b",
    ]),
    ("Mounts", [
        r"\bengine mount\b", r"\bengine mounting\b", r"\bgearbox mount\b", r"\btransmission mount\b", r"\bbody mount\b",
        r"\bmounting\b", r"\bmount bracket\b", r"\bmount\b",
    ]),
    ("Body & Interior", [
        r"\bbumper\b", r"\bgrille\b", r"\bgrill\b", r"\bdoor\b", r"\bwindow\b", r"\bglass\b", r"\bmirror\b",
        r"\bwindscreen\b", r"\bwindshield\b", r"\broof\b", r"\bsunroof\b", r"\bbonnet\b", r"\bhood\b", r"\bfender\b",
        r"\bwing\b", r"\bquarter panel\b", r"\bbody panel\b", r"\bseat\b", r"\bdashboard\b", r"\btrim\b",
        r"\bairbag\b", r"\bseat belt\b", r"\bseatbelt\b", r"\bconsole\b", r"\bhandle\b", r"\block\b", r"\blatch\b",
        r"\bhinge\b", r"\bclo?ve?r\b", r"\bparcel shelf\b", r"\bheadliner\b", r"\bcarpet\b", r"\bmat\b",
        r"\bboot lid\b", r"\btailgate\b", r"\bbadge\b", r"\bemblem\b", r"\bmoulding\b", r"\bmolding\b", r"\bpillar\b",
    ]),
]
COMP = {cat: re.compile("|".join(pats), re.I) for cat, pats in RULES}
PRIORITY = [c for c, _ in RULES] + ["Repair"]
CATCH = {"Repair": None}

def classify(row):
    title = " ".join(str(row.get(k) or "") for k in ("title", "series", "variant")).lower()
    parts = row.get("parts") or []
    names = [str(p.get("name") or "").lower() for p in parts[:40] if p.get("name")]
    scores = {}
    for cat, _ in RULES:
        rx = COMP[cat]
        # Mounts and Service need specific matches, avoid generic "mount"/plug noise
        if cat == "Mounts":
            rx2 = re.compile(r"\b(engine|gearbox|transmission|body|radiator|compressor) mount(ing)?\b|\bmount bracket\b", re.I)
            s = 0
            if rx2.search(title): s += 4
            s += sum(1 for n in names if rx2.search(n))
            scores[cat] = s
            continue
        s = 0
        if rx.search(title): s += 3
        # title may hold weighted words from group name: add second hit if many matches
        s += min(3, len(set(m.group(0) for m in rx.finditer(title))))
        for n in names:
            if rx.search(n): s += 1
        scores[cat] = s
    # small bias so specific mechanical groups win ties over generic engine/electrical
    bias = {"Service & Filters": 0, "Brakes": 0, "Suspension & Steering": 0, "Transmission & Driveline": 0, "Cooling & HVAC": 0,
            "Electrical": 0, "Fuel & Exhaust": 0, "Engine & Timing": 0, "Mounts": 1, "Body & Interior": 0}
    best = max(PRIORITY[:-1], key=lambda c: (scores.get(c, 0) + (bias.get(c, 0) if scores.get(c, 0) > 0 else 0), -PRIORITY.index(c)))
    if scores.get(best, 0) == 0:
        return "Repair"
    # If Engine and Body & Interior both score, choose engine when engine score strong
    if best == "Engine & Timing" and scores.get("Electrical", 0) > scores["Engine & Timing"] + 2:
        best = "Electrical"
    return best

def decode_link(x):
    try:
        return base64.b64decode(urllib.parse.unquote(x.split("&l=")[1].replace("&amp;", ""))).decode("utf8", "ignore")
    except Exception:
        return ""

def curl(url, ref):
    for _ in range(2):
        p = subprocess.run(["curl", "-sS", "--http1.1", "-m", "25", "-A", UA, "-e", ref, url], capture_output=True, text=True)
        if len(p.stdout) > 500:
            return p.stdout
    return ""

def subaru_ranges():
    h = curl("https://www.catcar.info/subaru/?lang=en", "https://www.catcar.info/")
    urls = [x.replace("http://", "https://").replace("&amp;", "&") for x in re.findall(r'href="([^"]*catcar\.info/[^"]*&l=[^"]+)"', h)]
    reg = next((u for u in urls if "Europe (LHD)" in decode_link(u)), None)
    out = {}
    if not reg:
        return out
    rh = curl(reg, "https://www.catcar.info/subaru/?lang=en")
    for x in re.findall(r'href="([^"]*catcar\.info/[^"]*&l=[^"]+)"', rh):
        u = x.replace("http://", "https://").replace("&amp;", "&")
        d = decode_link(u)
        if "st==30" not in d:
            continue
        m = re.search(r'"30":"([^"]+)"', d)
        if not m:
            continue
        name = m.group(1).replace("\\/", "/")
        s = re.search(r"start==(\d{4})", d)
        e = re.search(r"end==(\d{4})", d)
        if s:
            out[name] = (int(s.group(1)), int(e.group(1)) if e else None)
    # Cap open-ended ranges at the start of the next series for the same model family.
    groups = {}
    for name, (ys, ye) in out.items():
        prefix = re.split(r"[\s(]", name)[0]
        groups.setdefault(prefix, []).append(name)
    for prefix, names in groups.items():
        names.sort(key=lambda n: out[n][0])
        for i, n in enumerate(names[:-1]):
            ys, ye = out[n]
            nxt = out[names[i + 1]][0]
            if (not ye or ye >= nxt) and nxt > ys:
                out[n] = (ys, nxt - 1)
    return out

def year_range(row):
    ys, ye = row.get("ys"), row.get("ye")
    if ys:
        return int(ys), int(ye) if ye else None
    text_fields = [str(row.get(k) or "") for k in ("series", "variant", "title")]
    # leading year e.g. "2011 Accord"
    m = re.match(r"^\s*((?:19|20)\d{2})\b", text_fields[0])
    if m:
        y = int(m.group(1))
        return y, y
    for t in text_fields:
        # open or closed range like "2014-", "(2017-)", "04/2008-", "2016-2020", "2015/2019"
        m = re.search(r"(?:^|[\s(/])((?:19|20)\d{2})\s*[-/]\s*((?:19|20)\d{2})?", t)
        if m:
            y1 = int(m.group(1))
            y2 = int(m.group(2)) if m.group(2) else None
            if y1 >= 1950 and y1 <= 2030:
                return y1, y2
        # standalone year in variant e.g. Audi "1994", SEAT "2019"
        m = re.fullmatch(r"\s*((?:19|20)\d{2})\s*", t)
        if m:
            y = int(m.group(1))
            return y, y
    return None, None

def main():
    rows = json.load(open(OUT))
    try:
        ranges = subaru_ranges()
        print("subaru ranges", len(ranges), list(ranges.items())[:4])
    except Exception as e:
        ranges = {}
        print("subaru range fetch failed", e)
    before = {}
    after = {}
    changed = 0
    for r in rows:
        old = r.get("category") or "Repair"
        before[old] = before.get(old, 0) + 1
        if r.get("make") == "Subaru":
            key = r.get("series")
            if key in ranges:
                r["ys"], r["ye"] = ranges[key][0], ranges[key][1]
        ys, ye = year_range(r)
        if ys:
            r["ys"] = ys
            if ye:
                r["ye"] = ye
            elif "ye" in r and r["ye"]:
                r["ye"] = r["ye"]
        new = classify(r)
        r["category"] = new
        after[new] = after.get(new, 0) + 1
        if new != old:
            changed += 1
    json.dump(rows, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("changed", changed, "total", len(rows))
    print("before", dict(sorted(before.items(), key=lambda x: -x[1])))
    print("after ", dict(sorted(after.items(), key=lambda x: -x[1])))
    yrs = sum(1 for r in rows if r.get("ys"))
    print("rows with year range", yrs)

if __name__ == "__main__":
    main()
