#!/usr/bin/env python3
"""Add older Lexus catalog generations from Catcar.info /toyota/ (Europe market).

The main Lexus crawler uses one catalog for each site model. This script crawls
the other older catalogs (GS300, IS200/300, LS430, LS460, LX470, RX300, RX400H
and similar). It takes up to 2 variants and 5 diagrams per variant, and up to
10 part numbers per diagram. Merges into data/oem-diagrams.json using sourceUrl.
"""
import importlib.util, json, os, re
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("lex", os.path.join(ROOT, "scripts", "fetch-catcar-lexus.py"))
lex = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lex)

OUT = os.path.join(ROOT, "data", "oem-diagrams.json")
# Catalogs already crawled by the main Lexus script.
USED = {
    "LEXUS CT200H 232510", "LEXUS ES2##/350/300H 282590", "LEXUS GS F 336510",
    "LEXUS GS SERIES 3325B0", "LEXUS GX460 782510", "LEXUS IS F 245510",
    "LEXUS LFA 481210", "LEXUS LS400 431210", "LEXUS LX450D/570 792560",
    "LEXUS NX300H/200T200 527510", "LEXUS RC F 246520", "LEXUS RC350300H/200T 245520",
    "LEXUS RX270/350/450H 521230", "LEXUS SC430 321250",
}
DIA_CAP = 5


def crawl_model(cat, site, mu, euro_url):
    hm = lex.curl(mu, euro_url)
    variants = [(lex.sts(d).get("60") or "", u) for d, u in lex.links(hm) if lex.stage(d) == "60"]
    picked, seen_code = [], set()
    for var, vu in variants:
        base = re.sub(r"[LR]$", "", var)
        if not var or base in seen_code:
            continue
        seen_code.add(base)
        picked.append((var, vu))
        if len(picked) >= 2:
            break
    series = re.sub(r"\s+\d{5,}$", "", cat).strip()
    rows = []
    for var, vu in picked:
        hv = lex.curl(vu, mu)
        diags = [(lex.sts(d).get("70") or "", u) for d, u in lex.links(hv) if lex.stage(d) == "70"]
        want = [(t, u) for t, u in diags if t and lex.DIAG_WANT.search(t)][:DIA_CAP]
        if not want:
            want = diags[:4]
        for title, du in want:
            hp = lex.curl(du, vu)
            row = lex.parse_diagram(hp, site, series, var, title, du)
            if row:
                rows.append(row)
    return rows


def main():
    h = lex.curl(lex.BRAND, "https://www.catcar.info/")
    euro_url = next((u for d, u in lex.links(h) if "market==euro" in d), None)
    if not euro_url:
        print("no euro market")
        return
    h1 = lex.curl(euro_url, lex.BRAND)
    models = [(lex.sts(d).get("30") or "", u) for d, u in lex.links(h1) if lex.stage(d) == "30"]
    jobs = []
    for cat, mu in models:
        if "LEXUS" not in cat.upper() or cat in USED:
            continue
        site = lex.site_model(cat)
        if site:
            jobs.append((cat, site, mu))
    print("old catalogs", len(jobs), [j[0] for j in jobs], flush=True)
    TMP = "/tmp/lexus_old_rows.json"
    DONE = "/tmp/lexus_old_done.json"
    out = json.load(open(TMP)) if os.path.exists(TMP) else []
    done = set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    jobs = [j for j in jobs if j[0] not in done]
    print("remaining", len(jobs), flush=True)
    with ThreadPoolExecutor(max_workers=5) as ex:
        futs = {ex.submit(crawl_model, j[0], j[1], j[2], euro_url): j for j in jobs}
        for f in as_completed(futs):
            j = futs[f]
            try:
                rows = f.result()
            except Exception as e:
                print("err", j[0], e, flush=True)
                rows = []
            out.extend(rows)
            done.add(j[0])
            json.dump(out, open(TMP, "w"), ensure_ascii=False, separators=(",", ":"))
            json.dump(sorted(done), open(DONE, "w"))
            print("done", j[0], "rows", len(rows), "total", len(out), flush=True)
    existing = json.load(open(OUT)) if os.path.exists(OUT) else []
    seen = set((r.get("make", ""), r.get("model", ""), r.get("sourceUrl") or r.get("diagramUrl") or "") for r in existing)
    added = 0
    for r in out:
        k = ("Lexus", r["model"], r.get("sourceUrl") or r["diagramUrl"])
        if k in seen:
            continue
        seen.add(k)
        existing.append(r)
        added += 1
    json.dump(existing, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("new", len(out), "added", added, "total", len(existing),
          "lexus", sum(1 for r in existing if r["make"] == "Lexus"), flush=True)


if __name__ == "__main__":
    main()
