// Add the shared EA888 water pump drive belt (06K 121 605 C) and its Bosch
// aftermarket cross-reference to OEM parts data.
import fs from "node:fs";

const partsFile = "data/oem-parts.json";
const crossFile = "data/oem-crossrefs.json";
const parts = JSON.parse(fs.readFileSync(partsFile, "utf8"));
const cross = JSON.parse(fs.readFileSync(crossFile, "utf8"));

const PART = "06K 121 605 C";
const NAME = "Water pump drive belt (toothed belt)";
const CATEGORY = "Engine & Timing";
const SOURCE = "Volkswagen Group parts listings; Bosch aftermarket catalogue";
const URL = "https://parts.vw.com/p/Volkswagen__Atlas/Engine-Timing-Belt/73357697/06K121605C.html";
const CHECKED = "2027-01-01";
const NOTE = "Toothed belt that drives the coolant pump on 1.8/2.0 TSI/TFSI EA888 Gen 3 and Gen 3B engines. It is not the engine timing belt. Also sold as Bosch 1 987 949 685 (67 teeth, 335 mm long, 12 mm wide). It replaces 06K 121 605. Check engine code, pump revision and VIN before you buy.";

const fit = {
  Audi: {
    "A3": "", "S3": "2017-2024", "A4": "", "A5": "", "A6": "", "A7": "",
    "Q2": "", "Q3": "", "Q5": "", "Q7": "", "Q8": "", "TT": "",
  },
  Cupra: { "Ateca": "2016-2024", "Leon": "", "Formentor": "" },
  SEAT: { "Ateca": "2016-2024", "Leon": "", "Leon Cupra": "", "Tarraco": "2019-2024" },
  Volkswagen: {
    "Golf": "2012-2021", "Golf GTI / GTD / GTE": "", "Golf R": "", "Passat": "",
    "Arteon": "2017+", "Tiguan": "", "Tiguan Allspace": "", "T-Roc": "",
    "T-Roc R": "", "Touareg": "", "Touran": "", "Sharan": "", "Polo": "",
    "Polo GTI": "", "Beetle": "", "Scirocco": "", "Jetta / Vento / Bora": "",
  },
  "Škoda": { "Octavia": "", "Octavia RS": "", "Superb": "", "Karoq": "2018-2024", "Kodiaq": "" },
};

const key = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const baseRow = (make, model, year) => ({
  make, model,
  engine: "EA888 Gen 3 / 3B TSI/TFSI petrol",
  year,
  category: CATEGORY,
  name: NAME,
  partNumber: PART,
  note: NOTE,
  source: SOURCE,
  sourceUrl: URL,
  checked: CHECKED,
});

// Fix the existing Golf row that had a wrong diesel engine label.
const oldGolf = parts.find(r => key(r.partNumber).includes("06K121605C") && r.make === "Volkswagen" && r.model === "Golf");
if (oldGolf) Object.assign(oldGolf, baseRow("Volkswagen", "Golf", oldGolf.year || "2012-2021"));

const have = new Set(parts.filter(r => key(r.partNumber).includes("06K121605C")).map(r => r.make + "|" + r.model));
let added = 0;
for (const [make, models] of Object.entries(fit)) {
  for (const [model, year] of Object.entries(models)) {
    if (have.has(make + "|" + model)) continue;
    parts.push(baseRow(make, model, year));
    have.add(make + "|" + model);
    added++;
  }
}

// Add Bosch aftermarket cross-reference for the shared OEM number.
const crossKey = key("06K121605C");
let entry = cross.find(c => key(c.oemNumber) === crossKey);
if (!entry) {
  entry = {
    oemNumber: "06K121605C",
    name: NAME,
    category: CATEGORY,
    vehicleMakes: [],
    totalAftermarket: 1,
    aftermarket: [{ supplier: "BOSCH", articleNo: "1 987 949 685" }],
    source: SOURCE,
    sourceUrl: URL,
    checked: CHECKED,
  };
  cross.push(entry);
} else {
  entry.name = NAME;
  entry.category = CATEGORY;
  entry.totalAftermarket = 1;
  entry.aftermarket = [{ supplier: "BOSCH", articleNo: "1 987 949 685" }];
  entry.source = SOURCE;
  entry.sourceUrl = URL;
  entry.checked = CHECKED;
}
entry.vehicleMakes = Object.keys(fit);

fs.writeFileSync(partsFile, JSON.stringify(parts));
fs.writeFileSync(crossFile, JSON.stringify(cross, null, 2));
console.log("added part rows", added, "total base parts", parts.length, "crossrefs", cross.length);
