// Shared parsing helpers for the external automotive datasets.
// Sources (cloned read-only; no app code is copied from them):
//   lifeofcapo/car-api          car-parts.json, car-brands.json
//   Wal33D/dtc-database         data/dtc_codes.db (dtc_definitions table)
//   foerbsnavi/OBDex            data/generic/*.yaml (enriched generic OBD-II codes)
//   daimik/Car-Log              app/db.py SEED_TYPES (starter maintenance catalog)
//   api-evangelist/vehicle-databases  ServiceItem / MaintenanceInterval schema (published on apis.io)

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import YAML from "yaml";

export function normKey(value) {
  return String(value ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function loadVehicleData(root) {
  const code = fs.readFileSync(path.join(root, "vehicles.js"), "utf8");
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.window.VEHICLE_DATA;
}

// --- 1. car-api: generations -------------------------------------------------
export function buildGenerations(carBrands) {
  const brands = {};
  let brandsCount = 0, modelsCount = 0, gensCount = 0, openEnded = 0;
  for (const b of carBrands) {
    const brandKey = normKey(b.brand);
    if (!brandKey || !Array.isArray(b.models)) continue;
    brandsCount++;
    const models = {};
    for (const m of b.models) {
      const modelKey = normKey(m.name);
      if (!modelKey) continue;
      const byName = new Map();
      for (const g of (m.generations || [])) {
        const name = String(g.name || "").trim();
        if (!name) continue;
        const from = Number(g.yearFrom) || null;
        const to = g.yearTo ? Number(g.yearTo) : null;
        gensCount++;
        if (!to) openEnded++;
        if (byName.has(name)) {
          const prev = byName.get(name);
          if (from && (!prev[1] || from < prev[1])) prev[1] = from;
          if (to && (!prev[2] || to > prev[2])) prev[2] = to;
          if (prev[2] && !to) prev[2] = null;
        } else {
          byName.set(name, [name, from, to]);
        }
      }
      const gens = [...byName.values()];
      if (!gens.length) continue;
      models[modelKey] = { name: String(m.name).trim(), gens };
      modelsCount++;
    }
    if (Object.keys(models).length) brands[brandKey] = { name: String(b.brand).trim(), models };
  }
  return {
    data: {
      source: "lifeofcapo/car-api car-brands.json (generation year mappings)",
      generated: new Date().toISOString().slice(0, 10),
      stats: { brands: brandsCount, models: modelsCount, generations: gensCount, openEnded },
      brands,
    },
    stats: { brands: brandsCount, models: modelsCount, generations: gensCount, openEnded },
  };
}

// --- 2. car-api: parts tree --------------------------------------------------
const PART_CATEGORIES = {
  braking: "Braking",
  suspension: "Suspension & Steering",
  engine: "Engine",
  filtration: "Filtration",
  transmission: "Transmission & Drivetrain",
  climate: "Air Conditioning",
  cooling: "Cooling & Heating",
  exhaust: "Exhaust & Emissions",
  fuel: "Fuel System",
  electrical: "Electrical & Lighting",
  body: "Body & Exterior",
  interior: "Interior",
  wheels: "Wheels & Tyres",
  fluids: "Fluids & Chemicals",
  accessories: "Tools & Accessories",
  hardware: "Hardware & Fasteners",
};

const PART_ORDER = [
  "braking", "filtration", "engine", "suspension", "transmission", "cooling", "climate",
  "exhaust", "fuel", "electrical", "body", "interior", "wheels", "fluids", "hardware", "accessories",
];

function hasSub(s, ...words) { return words.some((w) => s.includes(w)); }

// Returns [categoryId, subcategoryName]. The slug carries the English part name.
function classifyPart(slug) {
  const toks = slug.split("-");
  const s = "-" + slug + "-";
  const anyTok = (...w) => toks.some((t) => w.includes(t));

  // Fluids and chemicals (before "oil filter" etc.)
  if (hasSub(s, "-fluid-", "-fluids-") || ["brake-fluid", "washer-fluid", "refrigerant", "antifreeze-coolant", "coolant"].includes(slug) ||
      hasSub(s, "-cleaner", "-cleaner-", "-additive", "-additives", "-lubricant", "-grease", "-sealant", "-adhesive", "-paint", "-spray",
        "antigel", "-antifreeze", "-refrigerant", "-flush", "-conditioner", "-shampoo", "-polish", "-wax-")) {
    if (hasSub(s, "-brake-fluid")) return ["fluids", "Brake Fluid"];
    if (hasSub(s, "-coolant", "-antifreeze")) return ["fluids", "Coolant & Antifreeze"];
    if (hasSub(s, "-washer-fluid")) return ["fluids", "Screen Wash"];
    if (hasSub(s, "-oil-", "-oil") && anyTok("oil")) return ["fluids", "Oils & Lubricants"];
    return ["fluids", "Chemicals & Additives"];
  }

  // Filtration
  if (anyTok("filter", "filters") || hasSub(s, "-filter-", "particulate-filter", "cabin-filter")) {
    if (anyTok("cabin")) return ["filtration", "Cabin / Pollen Filters"];
    if (anyTok("fuel")) return ["filtration", "Fuel Filters"];
    if (anyTok("oil")) return ["filtration", "Oil Filters"];
    if (anyTok("air")) return ["filtration", "Air Filters"];
    return ["filtration", "Other Filters"];
  }

  // Braking
  if (hasSub(s, "-brake-", "-brakes-", "-abs-", "-abs", "handbrake", "parking-brake", "brake") || slug.startsWith("abs-") ||
      hasSub(s, "ebs-modulator", "caliper-guide-pin", "air-dryer")) {
    if (hasSub(s, "-pad")) return ["braking", "Brake Pads"];
    if (hasSub(s, "-disc", "-rotor")) return ["braking", "Brake Discs"];
    if (hasSub(s, "-caliper")) return ["braking", "Brake Calipers"];
    if (hasSub(s, "-drum", "-shoe")) return ["braking", "Brake Drums & Shoes"];
    if (hasSub(s, "-abs", "-ebs", "-esp", "-tone-ring", "-modulator", "stability")) return ["braking", "ABS & Stability Control"];
    if (hasSub(s, "-air-dryer", "-air-tank", "air-dryer")) return ["braking", "Air Brake System"];
    if (hasSub(s, "-master-cylinder", "-reservoir", "-booster", "-vacuum", "-pipe", "-hose", "-line", "-valve", "-cylinder", "-accumulator")) {
      return ["braking", "Hydraulics & Lines"];
    }
    return ["braking", "Brake System Parts"];
  }

  // Wheels and tyres
  if (anyTok("tire", "tires", "tyre", "tyres", "tpms") || slug.startsWith("tire-") ||
      hasSub(s, "-tire-", "-wheel-bolt", "-wheel-nut", "-wheel-stud", "-wheel-hub-cap", "-wheel-spacer", "-wheel-chock",
        "-alloy-wheel", "wheel-rim", "-wheel-hub", "-hub-flange", "-output-flange", "spare-wheel", "steel-wheel")) {
    if (hasSub(s, "tire-", "tyre-")) return ["wheels", "Tyres"];
    if (hasSub(s, "tpms", "pressure-sensor")) return ["wheels", "TPMS & Valves"];
    return ["wheels", "Wheels & Wheel Hardware"];
  }

  // Suspension and steering
  if (hasSub(s, "-shock", "-strut", "-spring", "-suspension", "-control-arm", "-ball-joint", "-tie-rod", "-track-rod", "-steering",
    "-stabilizer", "-sway", "-wishbone", "-knuckle", "-torsion-bar", "-wheel-bearing", "-hub-bearing", "panhard", "camber-", "bump-stop",
    "bushing", "hydraulic-sphere")) {
    // Steering wheel is interior, not suspension
    if (hasSub(s, "steering-wheel")) return ["interior", "Steering Wheel & Controls"];
    if (hasSub(s, "-shock", "-strut")) return ["suspension", "Shock Absorbers & Struts"];
    if (hasSub(s, "-spring", "-hydraulic-sphere")) return ["suspension", "Springs & Spheres"];
    if (hasSub(s, "-steering", "-tie-rod", "-track-rod", "panhard", "camber-")) return ["suspension", "Steering & Alignment"];
    if (hasSub(s, "-arm", "-joint", "-rod", "-bush", "-link", "-stabilizer", "-sway", "-knuckle", "-bearing", "-hub", "bump-stop", "subframe", "crossmember")) {
      return ["suspension", "Arms, Joints & Bearings"];
    }
    return ["suspension", "Suspension Parts"];
  }

  // Transmission and drivetrain
  if (hasSub(s, "-transmission", "-gearbox", "-clutch", "-differential", "-driveshaft", "-drive-shaft", "-cv-joint", "-cv-boot", "-axle",
    "-transfer-case", "-torque-converter", "-mechatronics", "-awd-", "-4wd-", "-4x4-", "-propeller", "-propshaft", "-final-drive",
    "-half-shaft", "-gear-selector", "-gear-shift", "-gear-knob", "-shift-", "gear-lever", "gear-wheel", "gear-position", "gear-selection",
    "paddle-shifters", "cvt-", "retarder", "power-take-off", "pto", "transmission-fluid", "gear-oil", "differential-oil")) {
    if (hasSub(s, "-fluid", "gear-oil", "differential-oil")) return ["fluids", "Transmission & Gear Oils"];
    if (hasSub(s, "-clutch")) return ["transmission", "Clutches"];
    if (hasSub(s, "automatic-transmission", "-gearbox", "-transmission", "-mechatronics", "-torque-converter", "-valve-body", "-planetary",
      "cvt-", "gear-wheel", "retarder", "power-take-off", "pto")) return ["transmission", "Gearbox & Transmission"];
    if (hasSub(s, "-axle", "-differential", "-driveshaft", "-drive-shaft", "-cv-", "-transfer-case", "-propshaft", "-propeller",
      "-half-shaft", "-awd", "-4wd", "-4x4", "-coupling", "output-flange", "intermediate-shaft", "center-support-bearing")) {
      return ["transmission", "Drivetrain, Axles & 4WD"];
    }
    return ["transmission", "Gear Selectors & Linkages"];
  }

  // Air conditioning
  if (slug.startsWith("ac-") || hasSub(s, "air-conditioning", "aircon", "climate-control", "receiver-drier", "refrigeration-unit")) {
    return ["climate", "Air Conditioning"];
  }

  // Cooling and heating
  if (hasSub(s, "-radiator", "-thermostat", "-water-pump", "-coolant", "-cooler", "-fan", "-heater", "-intercooler", "-expansion-tank",
    "-viscous-", "-cooling", "heat-exchanger", "blower-motor", "hvac-flap", "exterior-air-duct")) {
    if (hasSub(s, "-heater", "blower-motor", "hvac-")) return ["cooling", "Heating & Blower"];
    if (hasSub(s, "-fan", "-radiator", "-intercooler", "-cooler", "heat-exchanger")) return ["cooling", "Radiators, Fans & Coolers"];
    return ["cooling", "Cooling System"];
  }

  // Exhaust and emissions
  if (hasSub(s, "-exhaust", "-muffler", "-catalytic", "-dpf", "-adblue", "-egr", "-scr-", "-lambda", "-oxygen-sensor", "-emission",
    "-silencer", "-tailpipe", "eolys", "secondary-air-pump", "adsorber")) {
    if (hasSub(s, "-adblue", "-scr", "-dpf", "-egr", "eolys", "adsorber", "secondary-air")) return ["exhaust", "Emissions & SCR (AdBlue)"];
    return ["exhaust", "Exhaust System"];
  }

  // Fuel system
  if (hasSub(s, "-fuel-", "-fuel", "-injector", "-injection", "-accelerator-pedal", "-throttle", "-intake-", "-air-filter-housing",
    "-air-filter-cover", "-air-filter-resonator", "high-pressure-pump", "priming-pump", "gas-reducer", "carburetor")) {
    if (hasSub(s, "-filter")) return ["filtration", "Fuel Filters"];
    if (hasSub(s, "-throttle", "-accelerator", "-intake", "-air-filter", "carburetor")) return ["engine", "Intake & Throttle"];
    return ["fuel", "Fuel System"];
  }

  // Engine
  if (hasSub(s, "-engine", "-piston", "-crankshaft", "-camshaft", "-valve", "-timing", "-turbo", "-cylinder", "-gasket", "-oil-pan",
    "-oil-pump", "-oil-cooler", "-oil-level", "-dipstick", "-spark-plug", "-glow-plug", "-ignition-coil", "-coil", "-vanos", "-vvt",
    "-balance-shaft", "-crank", "-pcv", "-oil-separator", "-mount", "-belt-", "-drive-belt", "-chain", "-supercharger", "-wastegate",
    "-head-", "-engine-block", "-oil-cap", "-oil-dipstick", "-rocker", "-pushrod", "-flywheel", "-harmonic", "-intake-manifold", "inlet",
    "-oil-filler", "-oil-jet", "-oil-pickup", "-oil-pipe", "-oil-seal", "connecting-rod", "main-bearing", "bearing-shells", "eccentric-shaft",
    "distributor-", "idler-pulley", "tensioner", "pulley", "thrust-bearing", "oil-filler", "oil-seal", "oil-pipe", "timing-chain")) {
    if (hasSub(s, "-mount")) return ["engine", "Engine Mounts"];
    if (hasSub(s, "-belt", "-chain", "-timing", "tensioner", "pulley", "idler")) return ["engine", "Timing & Drive Belts"];
    if (hasSub(s, "-turbo", "-supercharger", "-wastegate")) return ["engine", "Turbo & Supercharger"];
    if (hasSub(s, "-plug", "-coil", "-ignition", "distributor-")) return ["engine", "Ignition & Glow Plugs"];
    if (hasSub(s, "-gasket", "oil-seal", "o-ring")) return ["engine", "Gaskets & Seals"];
    if (hasSub(s, "-valve", "-camshaft", "-crankshaft", "-piston", "-vvt", "-vanos", "-rocker", "-connecting-rod", "bearing-shells",
      "eccentric-shaft", "oil-jet", "oil-pickup", "oil-pipe")) return ["engine", "Valvetrain & Internals"];
    return ["engine", "Engine Parts"];
  }

  // Electrical and lighting
  if (hasSub(s, "-battery", "-alternator", "-starter", "-sensor", "-switch", "-wiring", "-harness", "-fuse", "-relay", "-module", "-ecu",
    "-lamp", "-light", "-bulb", "-horn", "-alarm", "-cable", "-terminal", "-antenna", "-audio", "-speaker", "-radio", "-navigation",
    "-camera", "-display", "-screen", "-cluster", "-instrument", "-usb", "-bluetooth", "-ignition", "-charging", "-voltage", "-gateway",
    "-transponder", "-key", "-immobilizer", "-siren", "-tuner", "cruise-control", "headlight", "turn-signal", "turn-repeater", "xenon",
    "diagnostic-interface", "obd-", "on-board-computer", "power-distribution", "start-stop-button", "tachograph", "tachometer", "subwoofer",
    "car-phone", "cd-changer", "clock", "multi", "joystick", "hands-free", "inverter", "hybrid-traction-motor", "electric-motor",
    "combination-stalk", "turn-signal-stalk", "gear-retarder-stalk", "speedometer", "odometer", "actuator-motor", "servo-actuator", "pyrotechnic-squib")) {
    if (hasSub(s, "-lamp", "-light", "-bulb", "xenon", "headlight", "turn-signal", "turn-repeater", "reflector")) return ["electrical", "Lighting"];
    if (hasSub(s, "-battery", "-alternator", "-starter", "-charging", "-voltage", "inverter", "electric-motor", "hybrid-traction")) {
      return ["electrical", "Battery, Starting & Charging"];
    }
    if (hasSub(s, "-sensor", "-switch", "camera", "cruise-control", "obd-", "diagnostic-interface", "tachograph")) return ["electrical", "Sensors, Switches & Diagnostics"];
    if (hasSub(s, "-wiring", "-harness", "-fuse", "-relay", "-cable", "-terminal", "-connector", "power-distribution")) {
      return ["electrical", "Wiring, Fuses & Relays"];
    }
    if (hasSub(s, "-module", "-ecu", "control-module", "gateway", "on-board-computer", "bsi", "bsm", "bcm", "vcm")) return ["electrical", "Control Modules"];
    return ["electrical", "Electrical Components"];
  }

  // Interior
  if (hasSub(s, "-seat", "-armrest", "-dashboard", "-glove", "-console", "-mat", "-airbag", "-ashtray", "-interior", "-sun-visor",
    "-trim", "-knob", "-steering-wheel", "-floor-", "headliner", "headrest", "sun-visor", "cup-holder", "coat-hook", "parcel-shelf",
    "pedal", "footrest", "sleeper-bunk", "fold-out-table", "lumbar-support", "height-adjustment", "pyrotechnic-squib", "airbag")) {
    return ["interior", "Interior, Seats & Trim"];
  }

  // Body and exterior
  if (hasSub(s, "-bumper", "-door", "-hood", "-bonnet", "-fender", "-grille", "-grill", "-window", "-windscreen", "-windshield", "-glass",
    "-wiper", "-lock", "-handle", "-mirror", "-roof", "-sunroof", "-pillar", "-spoiler", "-panel", "-mudguard", "-mud-flap", "-liner",
    "-molding", "-weatherstrip", "-hinge", "-latch", "-striker", "-gas-strut", "-tow", "-body", "-chassis", "-frame", "-skid-plate",
    "-underbody", "-trunk", "-hatch", "-tailgate", "-shutter", "-gutter", "-sill", "-wing-", "-door-", "-gas-spring", "-release-", "-blind",
    "-lid", "-bracket", "bull-bar", "cab", "running-board", "tailboard", "nose-cut", "longitudinal-beam", "rail", "subframe", "crossmember",
    "tarpaulin", "rollover-protection", "emblem", "badge", "protective-mesh", "water-drain", "drain-gutter", "wind-deflector")) {
    if (hasSub(s, "-door", "door-")) return ["body", "Doors & Components"];
    if (hasSub(s, "-bumper", "-grille", "-grill", "bull-bar", "shutter")) return ["body", "Bumpers & Grilles"];
    if (hasSub(s, "-window", "-windscreen", "-windshield", "-glass", "-mirror", "-wiper", "-roof", "-sunroof", "-blind")) return ["body", "Glass, Mirrors, Wipers & Roof"];
    if (hasSub(s, "-hood", "-bonnet", "-fender", "-panel", "-trunk", "-hatch", "-tailgate", "-wing", "-sill", "-liner", "-body",
      "-chassis", "-frame", "-skid", "-underbody", "-subframe", "-crossmember", "-rail", "-beam", "bull-bar", "bull-bar", "running-board",
      "tailboard", "nose-cut", "mud-flap", "tarpaulin", "rollover-protection", "emblem", "badge", "cab")) return ["body", "Body Panels, Frame & Exterior Trim"];
    return ["body", "Latches, Locks & Exterior Hardware"];
  }

  // Tools and accessories
  if (hasSub(s, "-tool", "-wrench", "-jack", "-winch", "-rack", "-carrier", "-cover", "-tent", "-cargo", "-washer-", "-pressure-washer",
    "-vacuum", "-towing", "-bike", "trailer", "tail-lift", "fifth-wheel", "crane", "emergency-triangle", "fire-extinguisher", "first-aid",
    "flashlight", "complete-car-parts-set", "other-part", "landing-leg", "detachable-trailer", "trailer-hook")) {
    return ["accessories", "Tools, Towing & Accessories"];
  }

  // Hardware and fasteners
  if (hasSub(s, "bolt", "screw", "clip", "clamp", "nipple", "fastening-hook", "hose", "connector-plug", "other-part", "bushing", "o-ring-seal")) {
    return ["hardware", "Fasteners, Hoses & Fittings"];
  }

  return ["accessories", "Other Parts"];
}

const ACRONYMS = {
  abs: "ABS", ac: "AC", ecu: "ECU", tcs: "TCS", esp: "ESP", egr: "EGR", dpf: "DPF", scr: "SCR", adblue: "AdBlue",
  atf: "ATF", cvt: "CVT", awd: "AWD", wd: "WD", usb: "USB", aux: "Aux", tpms: "TPMS", maf: "MAF", map: "MAP", o2: "O2",
  ho2s: "HO2S", vvt: "VVT", vanos: "VANOS", bsm: "BSM", bsi: "BSI", bcm: "BCM", vcm: "VCM", cpc: "CPC", ffr: "FFR",
  hvac: "HVAC", led: "LED", hid: "HID", tv: "TV", cd: "CD", pto: "PTO", lpg: "LPG", cng: "CNG", obd: "OBD", ebs: "EBS",
  pdc: "PDC", mpv: "MPV", suv: "SUV", gps: "GPS", sim: "SIM", sd: "SD", dvd: "DVD", av: "AV", ac: "AC", "4x4": "4x4", "4wd": "4WD", "2wd": "2WD",
};

export function partNameFromSlug(slug) {
  return slug.split("-").map((w) => {
    const lower = w.toLowerCase();
    if (ACRONYMS[lower]) return ACRONYMS[lower];
    if (lower === "4") return "4";
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ").replace(/\b4 Circuit\b/, "4-Circuit").replace(/\b4 Speed\b/, "4-Speed").replace(/\b5 Speed\b/, "5-Speed").replace(/\b6 Speed\b/, "6-Speed");
}

export function buildParts(carParts) {
  const catMap = new Map();
  for (const id of PART_ORDER) catMap.set(id, { id, name: PART_CATEGORIES[id], subcategories: new Map() });
  const seen = new Set();
  let count = 0;
  for (const item of carParts) {
    const slug = String(item.slug || "").trim().toLowerCase();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const [catId, subName] = classifyPart(slug);
    const cat = catMap.get(catId);
    if (!cat.subcategories.has(subName)) cat.subcategories.set(subName, []);
    cat.subcategories.get(subName).push({ slug, name: partNameFromSlug(slug) });
    count++;
  }
  const categories = PART_ORDER.map((id) => {
    const cat = catMap.get(id);
    const subcategories = [...cat.subcategories.entries()]
      .map(([name, parts]) => ({ id: `${id}/${normKey(name)}`, name, parts: parts.sort((a, b) => a.name.localeCompare(b.name)) }))
      .sort((a, b) => b.parts.length - a.parts.length || a.name.localeCompare(b.name));
    return { id, name: cat.name, count: subcategories.reduce((n, s) => n + s.parts.length, 0), subcategories };
  }).filter((c) => c.count > 0);
  return {
    data: {
      source: "lifeofcapo/car-api car-parts.json (1,530 parts; English tree built from part slugs)",
      generated: new Date().toISOString().slice(0, 10),
      count,
      categories,
    },
    stats: { parts: count, categories: categories.length, subcategories: categories.reduce((n, c) => n + c.subcategories.length, 0) },
  };
}

// --- 3. OBD-II codes ---------------------------------------------------------
export const DTC_MANUFACTURER_LABELS = {
  ACURA: "Acura", BMW: "BMW", BUICK: "Buick", CADILLAC: "Cadillac", CHEVY: "Chevrolet", CHRYSLER: "Chrysler",
  DODGE: "Dodge", FORD: "Ford", GEO: "Geo", GM: "GM", GMC: "GMC", HONDA: "Honda", INFINITI: "Infiniti",
  JAGUAR: "Jaguar", JEEP: "Jeep", KIA: "Kia", LEXUS: "Lexus", LINCOLN: "Lincoln", MAZDA: "Mazda",
  MERCEDES: "Mercedes-Benz", MERCURY: "Mercury", MITSUBISHI: "Mitsubishi", NISSAN: "Nissan", OLDSMOBILE: "Oldsmobile",
  OTHER: "Other makes", PLYMOUTH: "Plymouth", PONTIAC: "Pontiac", SATURN: "Saturn", SUBARU: "Subaru", SUZUKI: "Suzuki",
  TOYOTA: "Toyota", VOLKSWAGEN: "Volkswagen",
};

// Which DTC manufacturer groups apply to a given UK make (normalised make -> group keys).
export const MAKE_DTC_GROUPS = {
  acura: ["ACURA"], bmw: ["BMW"], buick: ["GM", "BUICK"], cadillac: ["GM", "CADILLAC"], chevrolet: ["GM", "CHEVY"],
  chrysler: ["CHRYSLER"], dodge: ["DODGE"], ford: ["FORD"], geo: ["GEO"], gm: ["GM"], gmc: ["GM", "GMC"],
  honda: ["HONDA", "ACURA"], infiniti: ["INFINITI", "NISSAN"], jaguar: ["JAGUAR"], jeep: ["JEEP"], kia: ["KIA"],
  lexus: ["LEXUS", "TOYOTA"], lincoln: ["FORD", "LINCOLN"], mazda: ["MAZDA"], mercedesbenz: ["MERCEDES"],
  mercury: ["FORD", "MERCURY"], mitsubishi: ["MITSUBISHI"], nissan: ["NISSAN", "INFINITI"], oldsmobile: ["GM", "OLDSMOBILE"],
  plymouth: ["PLYMOUTH"], pontiac: ["GM", "PONTIAC"], saturn: ["GM", "SATURN"], subaru: ["SUBARU"], suzuki: ["SUZUKI"],
  toyota: ["TOYOTA", "LEXUS"], volkswagen: ["VOLKSWAGEN"], vw: ["VOLKSWAGEN"],
};

export function loadDtcRows(dtcRepoDir) {
  const dbPath = path.join(dtcRepoDir, "data", "dtc_codes.db");
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const rows = db.prepare("SELECT code, manufacturer, description, type, is_generic FROM dtc_definitions WHERE locale='en'").all();
  db.close();
  return rows.map((r) => ({
    code: String(r.code).trim().toUpperCase(),
    manufacturer: String(r.manufacturer || "").trim().toUpperCase(),
    description: String(r.description || "").trim(),
    type: String(r.type || "").trim().toUpperCase() || String(r.code).trim().charAt(0).toUpperCase(),
    isGeneric: Boolean(r.is_generic),
  }));
}

export function loadObdex(obdexRepoDir) {
  const dir = path.join(obdexRepoDir, "data", "generic");
  const out = new Map();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".yaml")).sort()) {
    const arr = YAML.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    if (!Array.isArray(arr)) continue;
    for (const e of arr) {
      if (e && e.code) out.set(String(e.code).trim().toUpperCase(), e);
    }
  }
  return out;
}

function trimText(value, max) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf(", "));
  return (end > max * 0.6 ? cut.slice(0, end + 1) : cut.trimEnd()) + "…";
}

function obdexEntry(e, opts = {}) {
  const full = Boolean(opts.full);
  const en = (v) => (v && typeof v === "object" ? v.en : v) || "";
  const desc = en(e.description);
  const causes = (e.common_causes || []).map((c) => ({ likelihood: c.likelihood || "medium", label: en(c.label) })).filter((c) => c.label);
  const symptoms = (e.symptoms || []).map((x) => en(x)).filter(Boolean);
  const repair = e.repair ? {
    difficulty: e.repair.difficulty ?? null,
    diyPossible: e.repair.diy_possible ?? null,
    costEur: Array.isArray(e.repair.estimated_cost_eur) ? e.repair.estimated_cost_eur : null,
    hours: Array.isArray(e.repair.estimated_hours) ? e.repair.estimated_hours : null,
  } : null;
  const flags = e.flags ? {
    mil: Boolean(e.flags.mil),
    emissions: Boolean(e.flags.emissions_relevant),
    driveCycle: Boolean(e.flags.drive_cycle_required),
    limpMode: Boolean(e.flags.limp_mode_possible),
  } : null;
  return {
    title: en(e.title),
    description: full ? desc : trimText(desc, 420),
    symptoms: full ? symptoms : symptoms.slice(0, 4),
    causes: full ? causes : causes.slice(0, 4),
    repair,
    flags,
    related: full ? (e.related_codes || []) : (e.related_codes || []).slice(0, 8),
    category: e.category || "",
    sources: full ? (e.sources || []) : [],
    reviewed: e.reviewed || null,
  };
}

// Build merged OBD rows for the DB and compact datasets for the static site.
export function buildObd(dtcRows, obdexMap, commonCodes = []) {
  // Generic: union of dtc generic codes and OBDex codes
  const generic = new Map();
  const dtcGeneric = new Map();
  for (const r of dtcRows) if (r.isGeneric || r.manufacturer === "GENERIC") dtcGeneric.set(r.code, r);
  const allGenericCodes = new Set([...dtcGeneric.keys(), ...obdexMap.keys()]);
  const dbRows = [];
  let enrichedCount = 0;
  const obdexEntries = {};
  for (const code of [...allGenericCodes].sort()) {
    const dtc = dtcGeneric.get(code);
    const ox = obdexMap.get(code);
    const title = ox ? (ox.title?.en || ox.title || "") : dtc?.description || code;
    const type = code.charAt(0);
    dbRows.push({
      code,
      manufacturer: "Generic",
      manufacturer_key: "GENERIC",
      brand_norm: null,
      is_generic: true,
      type,
      category: ox?.category || null,
      title,
      description: ox ? (ox.description?.en || dtc?.description || "") : dtc?.description || "",
      symptoms: ox ? (ox.symptoms || []).map((x) => x.en).filter(Boolean) : [],
      causes: ox ? (ox.common_causes || []).map((c) => ({ likelihood: c.likelihood || "medium", label: c.label?.en || "" })).filter((c) => c.label) : [],
      repair: ox?.repair ? {
        difficulty: ox.repair.difficulty ?? null,
        diy_possible: ox.repair.diy_possible ?? null,
        estimated_cost_eur: ox.repair.estimated_cost_eur ?? null,
        estimated_hours: ox.repair.estimated_hours ?? null,
      } : null,
      flags: ox?.flags || null,
      related_codes: ox?.related_codes || [],
      enriched: Boolean(ox),
      sources: ox?.sources || [],
      reviewed: ox?.reviewed || null,
      source: ox ? "foerbsnavi/OBDex + Wal33D/dtc-database" : "Wal33D/dtc-database",
    });
    if (ox) {
      enrichedCount++;
      obdexEntries[code] = obdexEntry(ox, { full: false });
    } else {
      obdexEntries[code] = { title, description: trimText(dtc?.description || "", 300), symptoms: [], causes: [], repair: null, flags: null, related: [], category: "" };
    }
  }

  // Manufacturer-specific codes from dtc-database
  let mfgCount = 0;
  const groups = {};
  for (const r of dtcRows) {
    if (r.isGeneric || r.manufacturer === "GENERIC") continue;
    const key = r.manufacturer;
    const label = DTC_MANUFACTURER_LABELS[key] || key;
    const brandNorm = key === "OTHER" ? null : normKey(label);
    dbRows.push({
      code: r.code,
      manufacturer: label,
      manufacturer_key: key,
      brand_norm: brandNorm,
      is_generic: false,
      type: r.type,
      category: null,
      title: r.description,
      description: r.description,
      symptoms: [],
      causes: [],
      repair: null,
      flags: null,
      related_codes: [],
      enriched: false,
      sources: [],
      reviewed: null,
      source: "Wal33D/dtc-database",
    });
    if (!groups[key]) groups[key] = { label, codes: [] };
    groups[key].codes.push([r.code, r.description]);
    mfgCount++;
  }
  for (const g of Object.values(groups)) g.codes.sort((a, b) => a[0].localeCompare(b[0]));

  // Static index: generic code + title list, split details by 3-char code prefix.
  const genericIndex = Object.keys(obdexEntries).sort().map((code) => [code, obdexEntries[code].title || ""]);
  const chunks = {};
  for (const [code, entry] of Object.entries(obdexEntries)) {
    const prefix = code.slice(0, 3);
    if (!chunks[prefix]) chunks[prefix] = {};
    chunks[prefix][code] = entry;
  }
  const common = [];
  for (const code of commonCodes) {
    const entry = obdexEntries[code];
    if (entry) common.push({ code, title: entry.title, description: trimText(entry.description, 240), category: entry.category || "" });
  }

  return {
    dbRows,
    manufacturers: {
      source: "Wal33D/dtc-database (manufacturer-specific codes)",
      generated: new Date().toISOString().slice(0, 10),
      makeGroups: MAKE_DTC_GROUPS,
      groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, { label: v.label, codes: v.codes }])),
    },
    genericIndex: {
      source: "foerbsnavi/OBDex + Wal33D/dtc-database (generic OBD-II codes)",
      generated: new Date().toISOString().slice(0, 10),
      codes: genericIndex,
    },
    chunks,
    common,
    stats: {
      dbRows: dbRows.length,
      generic: allGenericCodes.size,
      enriched: enrichedCount,
      manufacturerSpecific: mfgCount,
      manufacturerGroups: Object.keys(groups).length,
      genericIndexCodes: genericIndex.length,
      chunks: Object.keys(chunks).length,
      common: common.length,
    },
  };
}

export const COMMON_OBD_CODES = [
  "P0011", "P0016", "P0087", "P0088", "P0093", "P0101", "P0106", "P0113", "P0117", "P0118", "P0120", "P0128",
  "P0130", "P0133", "P0135", "P0141", "P0171", "P0172", "P0174", "P0175", "P0200", "P0230", "P0300", "P0301",
  "P0302", "P0303", "P0304", "P0325", "P0335", "P0340", "P0400", "P0401", "P0403", "P0420", "P0430", "P0441",
  "P0442", "P0446", "P0455", "P0500", "P0505", "P0507", "P0562", "P0601", "P0606", "P0700", "P0715", "P0720",
  "P0740", "P0741", "P0750", "P0755", "P1101", "P2002", "P2015", "P2101", "P2119", "P2135", "U0100", "U0101",
  "U0121", "U0155", "B0001", "C0035",
];

// --- 4. Service schedules ----------------------------------------------------
// Based on daimik/Car-Log app/db.py SEED_TYPES (14 starter tasks) and the
// Vehicle Databases ServiceItem + MaintenanceInterval structure:
//   serviceId, name, category, description, fluidSpec, quantity, laborHours,
//   oilFilterPartNumber, intervalMiles (+ intervalMonths, mileage, label).
// Car-Log intervals are km; miles are converted (1 km = 0.621371 mi) and rounded.
export function buildSchedules() {
  const items = [
    {
      serviceKey: "oil-change", name: "Engine Oil and Filter Change", category: "Engine",
      description: "Drain engine oil, replace the oil filter and refill with the correct oil to the manufacturer specification. Reset the service light.",
      intervalMiles: 6000, intervalMonths: 12, fluidSpec: "Engine oil to manufacturer spec (e.g. 0W-20, 5W-30)", quantity: "With filter change", laborHours: 0.5, appliesFuel: "ice", sourceKm: 10000,
      note: "Converted from 10,000 km. Many UK diesels use 10,000 miles; check your handbook or service book.",
    },
    {
      serviceKey: "engine-air-filter", name: "Engine Air Filter", category: "Engine",
      description: "Check and replace the engine air filter element. Inspect the housing and seals.",
      intervalMiles: 18500, intervalMonths: 24, fluidSpec: "None", quantity: "1 filter element", laborHours: 0.3, appliesFuel: "ice", sourceKm: 30000,
      note: "Converted from 30,000 km. Replace sooner in dusty conditions.",
    },
    {
      serviceKey: "cabin-filter", name: "Cabin / Pollen Filter", category: "HVAC",
      description: "Replace the cabin (pollen) filter behind the glovebox or scuttle panel. Write the date on the new filter.",
      intervalMiles: 9000, intervalMonths: 12, fluidSpec: "None", quantity: "1 cabin filter", laborHours: 0.3, appliesFuel: "any", sourceKm: 15000,
      note: "Converted from 15,000 km.",
    },
    {
      serviceKey: "spark-plugs", name: "Spark Plugs", category: "Engine",
      description: "Replace spark plugs (petrol only). Check gaps and torque to spec; inspect coils while fitted.",
      intervalMiles: 37500, intervalMonths: 48, fluidSpec: "None", quantity: "4 (or engine cylinder count)", laborHours: 0.8, appliesFuel: "petrol", sourceKm: 60000,
      note: "Converted from 60,000 km. Diesel cars do not use spark plugs; check glow plugs instead.",
    },
    {
      serviceKey: "engine-coolant", name: "Engine Coolant", category: "Cooling",
      description: "Check strength and level at every service. Renew the coolant with the correct specification.",
      intervalMiles: 37500, intervalMonths: 48, fluidSpec: "Manufacturer coolant (e.g. G12++/G13, OAT, HOAT)", quantity: "To full", laborHours: 0.6, appliesFuel: "any", sourceKm: 60000,
      note: "Converted from 60,000 km. Check the handbook for the exact coolant type and lifetime.",
    },
    {
      serviceKey: "brake-fluid", name: "Brake Fluid", category: "Brakes",
      description: "Replace brake fluid (DOT 4 or as specified). Bleed all calipers and check for leaks.",
      intervalMiles: 37500, intervalMonths: 24, fluidSpec: "DOT 4 (or manufacturer spec)", quantity: "1 litre", laborHours: 0.7, appliesFuel: "any", sourceKm: 60000,
      note: "Converted from 60,000 km. Brake fluid is time-limited too: renew every 2 years.",
    },
    {
      serviceKey: "brake-pads", name: "Brake Pads", category: "Brakes",
      description: "Inspect brake pads and discs. Replace pads when worn to the limit or when the wear sensor triggers.",
      intervalMiles: 30000, intervalMonths: null, fluidSpec: "None", quantity: "Front or rear axle set", laborHours: 1.0, appliesFuel: "any", sourceKm: null,
      note: "Car-Log has no fixed interval for this item; 30,000 miles is a typical UK check/replace interval. Check at every service or 10,000 miles.",
    },
    {
      serviceKey: "transmission-fluid", name: "Transmission Fluid", category: "Transmission",
      description: "Check the gearbox oil level and condition. Replace the oil (and filter where fitted) to the manufacturer schedule.",
      intervalMiles: 37500, intervalMonths: 48, fluidSpec: "Manufacturer ATF or gear oil (e.g. DSG, CVT, 75W-90)", quantity: "To fill level", laborHours: 1.2, appliesFuel: "ice", sourceKm: 60000,
      note: "Car-Log has no fixed interval for this item; 60,000 km typical. Many 'sealed for life' boxes still benefit from an oil change.",
    },
    {
      serviceKey: "differential-oil", name: "Differential Oil", category: "Transmission",
      description: "Check and replace differential / final drive oil (and transfer box fluid on 4x4 vehicles).",
      intervalMiles: 37500, intervalMonths: 48, fluidSpec: "Gear oil to manufacturer spec (e.g. 75W-90)", quantity: "To fill level", laborHours: 0.8, appliesFuel: "ice", sourceKm: 60000,
      note: "Car-Log has no fixed interval for this item; 60,000 km typical.",
    },
    {
      serviceKey: "power-steering-fluid", name: "Power Steering Fluid", category: "Suspension",
      description: "Check the power steering fluid level. Replace if dirty or if the manufacturer specifies an interval.",
      intervalMiles: 37500, intervalMonths: 48, fluidSpec: "Power steering fluid to spec", quantity: "To fill level", laborHours: 0.4, appliesFuel: "ice", sourceKm: 60000,
      note: "Car-Log has no fixed interval for this item; 60,000 km typical. Electric steering needs no fluid.",
    },
    {
      serviceKey: "drive-belt-tensioner", name: "Drive Belt + Tensioner", category: "Engine",
      description: "Inspect the ancillary drive belt and tensioner. Replace a cracked or glazed belt and a noisy tensioner.",
      intervalMiles: 37500, intervalMonths: 48, fluidSpec: "None", quantity: "1 belt + tensioner if worn", laborHours: 0.7, appliesFuel: "ice", sourceKm: 60000,
      note: "Car-Log has no fixed interval for this item; 60,000 km typical.",
    },
    {
      serviceKey: "battery", name: "Battery", category: "Electrical",
      description: "Test battery health and charging voltage. Clean terminals and check the hold-down.",
      intervalMiles: null, intervalMonths: 60, fluidSpec: "None", quantity: "1 battery", laborHours: 0.3, appliesFuel: "any", sourceKm: null,
      note: "Car-Log has no fixed interval for this item; typical battery life is 3–5 years (60 months).",
    },
    {
      serviceKey: "wipers", name: "Wipers", category: "Body",
      description: "Replace windscreen wiper blades and top up screen wash. Check the rear wiper and washers.",
      intervalMiles: null, intervalMonths: 12, fluidSpec: "Screen wash (seasonal mix)", quantity: "1 pair + rear blade", laborHours: 0.2, appliesFuel: "any", sourceKm: null,
      note: "Car-Log has no fixed interval for this item; replace blades yearly.",
    },
    {
      serviceKey: "tyre-rotation", name: "Tyre Rotation", category: "Tires",
      description: "Rotate tyres (front to rear) where the manufacturer allows it. Check pressures, tread depth and tyre age.",
      intervalMiles: 6000, intervalMonths: 12, fluidSpec: "None", quantity: "4 tyres", laborHours: 0.3, appliesFuel: "any", sourceKm: null,
      note: "Car-Log has no fixed interval for this item; 6,000 miles typical. Check tread and pressures monthly.",
    },
    {
      serviceKey: "fuel-filter-diesel", name: "Fuel Filter (Diesel)", category: "Fuel",
      description: "Replace the diesel fuel filter and bleed the system. Check for water in the filter bowl.",
      intervalMiles: 20000, intervalMonths: 24, fluidSpec: "None", quantity: "1 fuel filter", laborHours: 0.5, appliesFuel: "diesel", sourceKm: null,
      note: "UK typical interval for diesel cars. Petrol cars use a long-life in-tank filter.",
    },
    {
      serviceKey: "ev-health-check", name: "EV Health Check (High-Voltage System)", category: "Electrical",
      description: "Check high-voltage battery state of health, charging cable, coolant level and software recalls at an EV-qualified workshop.",
      intervalMiles: 10000, intervalMonths: 12, fluidSpec: "None", quantity: "Inspection", laborHours: 0.8, appliesFuel: "ev", sourceKm: null,
      note: "EV equivalent of an oil service. Do not work on high-voltage components without training.",
    },
  ];
  const rows = items.map((it, i) => ({
    service_key: it.serviceKey,
    name: it.name,
    category: it.category,
    description: it.description,
    interval_miles: it.intervalMiles,
    interval_months: it.intervalMonths,
    fluid_spec: it.fluidSpec || null,
    quantity: it.quantity || null,
    labor_hours: it.laborHours ?? null,
    oil_filter_part_number: null,
    applies_fuel: it.appliesFuel || "any",
    make: null, model: null, make_norm: null, model_norm: null,
    source: it.sourceKm ? `daimik/Car-Log SEED_TYPES (${it.sourceKm.toLocaleString("en-GB")} km converted to miles)` : "daimik/Car-Log item + typical UK interval",
    note: it.note || null,
    sort_order: i + 1,
  }));
  return {
    data: {
      source: "daimik/Car-Log starter maintenance catalog + api-evangelist/vehicle-databases ServiceItem / MaintenanceInterval schema",
      generated: new Date().toISOString().slice(0, 10),
      schema: {
        serviceId: "service_key", name: "name", category: "category", description: "description", fluidSpec: "fluid_spec",
        quantity: "quantity", laborHours: "labor_hours", oilFilterPartNumber: "oil_filter_part_number", intervalMiles: "interval_miles",
        mileage: "interval_miles", months: "interval_months",
      },
      items: rows,
    },
    stats: { items: rows.length, withMiles: rows.filter((r) => r.interval_miles).length, withMonths: rows.filter((r) => r.interval_months).length },
  };
}
