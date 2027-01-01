#!/usr/bin/env python3
"""Build data/aircraft-pma.json from the FAA Parts Manufacturer Approval (PMA) open tables.

Source: OpenAirDocs (https://openairdocs.org/use), tables faa_pma (CC0 1.0), from the FAA Dynamic Regulatory System.
Each row pairs an FAA-approved aftermarket PMA part with the OEM part number it is approved to replace.
Needs pyarrow and the faa_pma.parquet file:
  curl -L https://openairdocs.org/data/latest/faa_pma.parquet -o /tmp/faa_pma.parquet
  python3 -m venv /tmp/pyenv && /tmp/pyenv/bin/pip install pyarrow
  /tmp/pyenv/bin/python scripts/fetch-aircraft-pma.py [/tmp/faa_pma.parquet]
"""
import collections, json, os, re, sys

import pyarrow.parquet as pq

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/faa_pma.parquet"
OUT = os.path.join(ROOT, "data", "aircraft-pma.json")
TODAY = "2027-01-01"

# FAA make -> site make name, body type
MAKE_MAP = {
    "CESSNA": ("Cessna", "Aeroplane"), "CESSNA AIRCRAFT": ("Cessna", "Aeroplane"),
    "PIPER": ("Piper", "Aeroplane"), "PIPER AIRCRAFT": ("Piper", "Aeroplane"),
    "BEECHCRAFT": ("Beechcraft", "Aeroplane"), "TEXTRON": ("Beechcraft", "Aeroplane"),
    "CIRRUS": ("Cirrus", "Aeroplane"), "MOONEY": ("Mooney", "Aeroplane"),
    "GRUMMAN": ("Grumman", "Aeroplane"), "MAULE": ("Maule", "Aeroplane"),
    "AERONCA": ("Aeronca", "Aeroplane"), "LUSCOMBE": ("Luscombe", "Aeroplane"),
    "TAYLORCRAFT": ("Taylorcraft", "Aeroplane"), "STINSON": ("Stinson", "Aeroplane"),
    "ROBINSON": ("Robinson Helicopter", "Helicopter"), "ROBINSON HELICOPTER": ("Robinson Helicopter", "Helicopter"),
    "BELL": ("Bell", "Helicopter"), "BELL HELICOPTER": ("Bell", "Helicopter"),
    "SCHWEIZER": ("Schweizer", "Helicopter"), "ENSTROM": ("Enstrom", "Helicopter"),
    "HUGHES": ("Hughes", "Helicopter"), "MD HELICOPTERS": ("MD Helicopters", "Helicopter"),
    "LYCOMING": ("Lycoming", "Aircraft engine"), "CONTINENTAL": ("Continental", "Aircraft engine"),
    "BOEING": ("Boeing", "Aeroplane"), "AIRBUS": ("Airbus", "Aeroplane"),
    "EMBRAER": ("Embraer", "Aeroplane"), "BOMBARDIER": ("Bombardier", "Aeroplane"),
    "LEARJET": ("Learjet", "Aeroplane"), "GULFSTREAM": ("Gulfstream", "Aeroplane"),
    "DASSAULT": ("Dassault", "Aeroplane"), "HAWKER": ("Hawker", "Aeroplane"),
    "DE HAVILLAND": ("De Havilland", "Aeroplane"),
}
# Cap rows per make so the public data file stays small.
MAX_ROWS_PER_MAKE = {"Boeing": 200, "Airbus": 200, "Embraer": 120, "Bombardier": 120, "Learjet": 120, "Gulfstream": 150, "Dassault": 120, "Hawker": 100, "De Havilland": 100}
DEFAULT_CAP = 300
MAX_MODELS_PER_MAKE = 25

CAT_RULES = [
    ("Brakes", r"brak|wheel|tyre|tire|caliper|disc|rotor"),
    ("Landing Gear", r"gear|strut|actuator|shock|oleo|axle|bearing|bush"),
    ("Electrical", r"battery|alternator|generator|starter|light|lamp|wire|wiring|switch|sensor|ignition|magneto|harness|antenna|avionic|radio|gps|transponder"),
    ("Fuel & Exhaust", r"fuel|pump|inject|nozzle|carb|exhaust|muffler|valve|tank|filter|oil"),
    ("Engine & Propeller", r"engine|cylinder|piston|crank|cam|prop|propeller|turbo|supercharg|governor|magneto|rocker|valve|bearing|gasket|seal"),
    ("Hydraulics", r"hydraulic|hose|line|cylinder|reservoir|servo|boost"),
    ("Cooling & Air", r"cool|radiator|oil cooler|air|vent|heat|duct|pressur|bleed"),
    ("Structure & Body", r"skin|panel|fairing|door|window|windshield|canopy|wing|strut|rib|frame|cowl|seat|interior|carpet|trim|placard"),
    ("Service & Filters", r"filter|screen|element|kit"),
]


def classify(text):
    s = (text or "").lower()
    for cat, pat in CAT_RULES:
        if re.search(pat, s):
            return cat
    return "Repair"


def clean(x):
    return re.sub(r"\s+", " ", str(x or "")).strip()


def clean_oem(raw):
    s = clean(raw)
    if not s or s.lower() in ("-", "n/a", "none", "null"):
        return ""
    if re.search(r"modification|mod part|^mod\b", s, re.I):
        return ""
    s = re.sub(r"\b(?:P/?N|PART\s*(?:NO\.?|NUMBER)?)\b\.?:?", " ", s, flags=re.I)
    s = re.sub(r"^(?:teledyne\s+continental|continental|lycoming|textron|cessna|piper|beechcraft|pratt\s*&\s*whitney|robinson|bell|honeywell|bendix|dukes|slick|tempest|champion|unison|hartzell|mccauley)\s+", "", s, flags=re.I)
    # take the first token that has a digit and looks like a part number
    m = re.search(r"[A-Z0-9][A-Z0-9.\-/]{1,}(?:\s+[A-Z0-9][A-Z0-9.\-/]{1,})?", s)
    if not m:
        return ""
    tok = m.group(0).strip(" .,-/")
    if len(tok) < 3 or len(tok) > 40 or not re.search(r"\d", tok):
        return ""
    return tok


def split_models(models):
    out = []
    for m in (models or []):
        for part in re.split(r"[,;]", str(m or "")):
            p = re.sub(r"\s+", " ", part).strip(" .")
            if not p or len(p) > 14:
                continue
            # keep clean model designations such as 172S, R-44, PA-28-181, 737-800
            if not re.match(r"^[A-Za-z0-9][A-Za-z0-9\-/]{1,13}$", p):
                continue
            if not re.search(r"\d", p):
                continue
            if re.search(r"P\.?N|INC|SERIES|MODEL|ALL|SEE", p, re.I):
                continue
            out.append(p.upper() if len(p) <= 4 else p)
    return out


def main():
    pf = pq.ParquetFile(SRC)
    cols = ["status", "holder", "pma_number", "part_number", "part_name", "replaces_part", "makes", "models", "drs_url", "approval_basis"]
    buckets = collections.defaultdict(list)
    model_count = collections.defaultdict(collections.Counter)
    body_by_make = {}
    for b in pf.iter_batches(batch_size=40000, columns=cols):
        d = b.to_pydict()
        for i in range(b.num_rows):
            if d["status"][i] != "Current":
                continue
            ms = d["makes"][i] or []
            names = []
            for m in ms:
                mu = clean(m).upper()
                if mu in MAKE_MAP:
                    site, body = MAKE_MAP[mu]
                    if site not in names:
                        names.append(site)
                    body_by_make[site] = body
            if not names:
                continue
            oem = clean_oem(d["replaces_part"][i])
            pname = clean(d["part_name"][i])
            pma_pn = clean(d["part_number"][i])
            if not oem or not pname or not pma_pn:
                continue
            if len(pname) > 120 or len(pma_pn) > 60:
                continue
            for site in names:
                buckets[site].append({
                    "oem": oem, "name": pname, "pmaPart": pma_pn,
                    "holder": clean(d["holder"][i])[:80], "pma": clean(d["pma_number"][i])[:30],
                    "models": split_models(d["models"][i]), "url": clean(d["drs_url"][i]),
                    "basis": clean(d["approval_basis"][i])[:80],
                })
    rows, models, stats = [], [], {}
    for site in sorted(buckets):
        items = buckets[site]
        # de-duplicate by OEM + PMA part number
        seen = set()
        uniq = []
        for it in items:
            k = (it["oem"].upper(), it["pmaPart"].upper())
            if k in seen:
                continue
            seen.add(k)
            uniq.append(it)
            for m in it["models"]:
                model_count[site][m] += 1
        cap = MAX_ROWS_PER_MAKE.get(site, DEFAULT_CAP)
        # keep rows that have at least one model, then fill up to the cap
        with_model = [it for it in uniq if it["models"]]
        without = [it for it in uniq if not it["models"]]
        picked = sorted(with_model, key=lambda x: (x["name"].lower(), x["oem"], x["pmaPart"]))[:cap]
        if len(picked) < cap:
            picked += sorted(without, key=lambda x: (x["name"].lower(), x["oem"]))[: cap - len(picked)]
        body = body_by_make.get(site, "Aeroplane")
        top_models = [m for m, _ in model_count[site].most_common(MAX_MODELS_PER_MAKE)]
        for m in top_models:
            models.append({"make": site, "model": m, "body": body})
        for it in picked:
            mods = ", ".join(it["models"][:4]) if it["models"] else ""
            note = (
                f"FAA-approved PMA part {it['pmaPart']} made by {it['holder']}"
                + (f" (PMA {it['pma']})" if it["pma"] else "")
                + f" is approved to replace OEM part {it['oem']}."
                + (f" Eligible models: {mods}." if mods else "")
                + " Source: FAA PMA records via OpenAirDocs (CC0 1.0). Check aircraft eligibility and airworthiness with a licensed engineer before you fit."
            )
            rows.append({
                "make": site,
                "model": (it["models"][0] if it["models"] else "All models"),
                "engine": "",
                "year": "",
                "category": classify(it["name"]),
                "name": it["name"][:120],
                "partNumber": it["oem"],
                "note": note[:240],
                "source": "FAA PMA database (OpenAirDocs, CC0 1.0)",
                "sourceUrl": it["url"] or "https://openairdocs.org/use",
                "checked": TODAY,
            })
        stats[site] = len(picked)
    rows.sort(key=lambda r: (r["make"], r["model"], r["category"], r["name"], r["partNumber"]))
    data = {
        "meta": {
            "source": "FAA Parts Manufacturer Approval (PMA) records, table faa_pma from OpenAirDocs",
            "sourceUrl": "https://openairdocs.org/use",
            "license": "CC0 1.0 (OpenAirDocs faa_pma table; FAA source records are US government works)",
            "checked": TODAY,
            "makes": stats,
            "models": len(models),
            "rows": len(rows),
            "note": "OEM part numbers here are the parts an FAA-approved aftermarket PMA part is approved to replace. They are not a full aircraft illustrated parts catalogue. Check aircraft eligibility and airworthiness with a licensed engineer before you fit any part.",
        },
        "models": models,
        "rows": rows,
    }
    json.dump(data, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    print("wrote", OUT, "rows", len(rows), "models", len(models), "makes", len(stats), stats)


if __name__ == "__main__":
    main()
