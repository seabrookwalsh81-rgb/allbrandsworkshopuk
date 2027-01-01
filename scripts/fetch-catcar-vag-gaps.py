#!/usr/bin/env python3
"""Fill low-count Skoda and SEAT models from the Catcar.info /audivw/ catalogue.

Targets SEAT Ibiza, Leon, Mii, Toledo and Skoda Rapid, Superb, Yeti, Roomster.
Crawls the 2 newest years, up to 5 wanted groups per year, and up to 7 diagrams
per group. Merges into data/oem-diagrams.json using sourceUrl as the key.
"""
import base64, html, json, os, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
BRAND_URL = "https://www.catcar.info/audivw/?lang=en"
TARGETS = {
    "SKODA": [("Rapid Europe", "Rapid"), ("Superb Europe", "Superb"), ("Yeti Europe", "Yeti"), ("Roomster Europe", "Roomster")],
    "SEAT": [("Ibiza/ST Europe", "Ibiza"), ("Leon Europe", "Leon"), ("Mii Europe", "Mii"), ("Toledo Europe", "Toledo")],
}
MAKE_NAME = {"SKODA": "Škoda", "SEAT": "SEAT"}
GROUP_WANT = re.compile(r"Engine|Fuel|Cool|Gearbox|Front axle|Rear axle|Wheels|Brakes|Electrics|Steering", re.I)
DIA_CAP = 7
GROUP_CAP = 5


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
        return json.loads(re.search(r"sts==(\{.*?\})", d).group(1))
    except Exception:
        return {}


def stage(d):
    m = re.search(r"st={1,2}(\d+)", d.replace(" ", ""))
    return m.group(1) if m else ""


def clean(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).replace("\xa0", " ").strip()


def parse_diagram(h, make, model, series, year, group, code, source_url):
    m = re.search(r'<img[^>]+src="(https?://ci\.catcar\.info/[^"]+\.(?:png|jpg|gif))"', h)
    img = html.unescape(m.group(1)) if m else ""
    if not img or "NO_IMAGE" in img:
        return None
    parts = []
    seen = set()
    for tr in re.findall(r'<tr[^>]*>([\s\S]*?)</tr>', h):
        tds = re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)
        if len(tds) < 5:
            continue
        v = [clean(x) for x in tds]
        c, pn, name = v[0], (v[2] or v[1]), v[3]
        note = v[4] if len(v) > 4 else ""
        qty = v[5] if len(v) > 5 else ""
        if not pn or not name:
            continue
        k = (pn, name, note)
        if k in seen:
            continue
        seen.add(k)
        parts.append({"code": c, "name": name, "partNumber": pn, "comment": note[:160], "qty": qty})
    if not parts:
        return None
    title = group + " / " + code + " — " + parts[0]["name"]
    return {"make": make, "model": model, "series": series, "variant": year, "title": title, "category": "Repair",
            "diagramUrl": img, "sourceUrl": source_url, "parts": parts[:80], "ys": int(year), "ye": int(year)}


def crawl_year(make, site, series, year, year_url, model_url):
    hy = curl(year_url, model_url)
    groups = [(sts(d).get("60") or "", u) for d, u in links(hy) if stage(d) == "60" and GROUP_WANT.search(sts(d).get("60") or "")]
    rows = []
    for grp, gu in groups[:GROUP_CAP]:
        hg = curl(gu, year_url)
        diags = [(sts(d).get("70") or "", u) for d, u in links(hg) if stage(d) == "70"]
        for code, du in diags[:DIA_CAP]:
            hp = curl(du, gu)
            row = parse_diagram(hp, make, site, series, year, grp, code, du)
            if row:
                rows.append(row)
    return rows


def main():
    brand_pages = {}
    h = curl(BRAND_URL, "https://www.catcar.info/")
    for d, u in links(h):
        m = re.search(r'"20":"(SKODA|SEAT)"', d)
        if m:
            brand_pages[m.group(1)] = u
    jobs = []
    for brand, items in TARGETS.items():
        bu = brand_pages.get(brand)
        if not bu:
            continue
        hm = curl(bu, BRAND_URL)
        model_links = []
        for d, u in links(hm):
            if stage(d) == "40":
                model_links.append((sts(d).get("40") or "", u))
        for catname, site in items:
            mu = next((u for n, u in model_links if n.lower().startswith(catname.lower())), None)
            if not mu:
                print("missing model", brand, catname, flush=True)
                continue
            hy = curl(mu, bu)
            years = []
            for d, u in links(hy):
                if stage(d) != "50":
                    continue
                y = sts(d).get("50") or ""
                my = re.match(r"(\d{4})", y)
                if my and int(my.group(1)) >= 1995 and y not in [z[0] for z in years]:
                    years.append((y, int(my.group(1)), u))
            years.sort(key=lambda x: -x[1])
            picked, seen_y = [], set()
            for y, yn, yu in years:
                if yn in seen_y:
                    continue
                seen_y.add(yn)
                picked.append((y, yn, yu))
                if len(picked) >= 2:
                    break
            for y, yn, yu in picked:
                jobs.append((MAKE_NAME[brand], site, catname + " " + y, str(yn), yu, mu))
            print("model", brand, site, "years", [p[1] for p in picked], flush=True)
    print("jobs", len(jobs), flush=True)
    existing = json.load(open(OUT)) if os.path.exists(OUT) else []
    print("todo", len(jobs), flush=True)
    TMP = "/tmp/vaggaps_rows.json"
    DONE = "/tmp/vaggaps_done.json"
    allrows = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    jobs = [j for j in jobs if (j[0] + "|" + j[1] + "|" + j[3]) not in done]
    print("remaining", len(jobs), flush=True)
    with ThreadPoolExecutor(max_workers=5) as ex:
        futs = {ex.submit(crawl_year, j[0], j[1], j[2], j[3], j[4], j[5]): j for j in jobs}
        for f in as_completed(futs):
            j = futs[f]
            try:
                rows = f.result()
            except Exception as e:
                print("err", j[1], j[3], e, flush=True)
                rows = []
            allrows.extend(rows)
            done.add(j[0] + "|" + j[1] + "|" + j[3])
            json.dump(allrows, open(TMP, "w"), ensure_ascii=False, separators=(",", ":"))
            json.dump(sorted(done), open(DONE, "w"))
            print("done", j[0], j[1], j[3], "rows", len(rows), flush=True)
    seen = set((r.get("make", ""), r.get("model", ""), r.get("sourceUrl") or r.get("diagramUrl") or "") for r in existing)
    added = 0
    for r in allrows:
        k = (r["make"], r["model"], r.get("sourceUrl") or r["diagramUrl"])
        if k in seen:
            continue
        seen.add(k)
        existing.append(r)
        added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("new", len(allrows), "added", added, "total", len(existing),
          "skoda", sum(1 for r in existing if r["make"] == "Škoda"),
          "seat", sum(1 for r in existing if r["make"] == "SEAT"), flush=True)


if __name__ == "__main__":
    main()
