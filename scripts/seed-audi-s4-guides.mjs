#!/usr/bin/env node
// Add Audi S4 (B8/8K) repair guides and cross-referenced poly-V belt guides
// to the public.repair_guides library. Facts come from the euro43 workshop
// manual image pack supplied by the site owner (fuse maps, alignment values,
// torque tables, wiring diagrams and the 2011 poly-V belt TSB).
// The guides are short original notes. No manual images or page text are copied.
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
// Usage: node scripts/seed-audi-s4-guides.mjs
const U = (process.env.SUPABASE_URL || "").replace(/\s+/g, "").replace(/\/+$/, "") || "https://mgluitlhxwygauyseqeb.supabase.co";
const K = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
if (!K) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is required.");
  process.exit(1);
}

const SOURCE_BASE = "Source: Audi A4/S4 (B8/8K) workshop manual image pack (euro43), supplied by the site owner, checked 2027-01-01. The pack covers Audi A4/S4 models from 2008 to 2016. Check your model year, build sticker, VIN and engine code.";
const SOURCE_BELT = "Source: Audi A4/S4 (B8/8K) workshop manual image pack (euro43), 2011 poly-V belt TSB model, VIN, part and tool tables, supplied by the site owner, checked 2027-01-01. Check your VIN, model year and engine code.";

function guide(id, brand, model, engine, category, title, tools, torques, steps, source = SOURCE_BASE) {
  return {
    id,
    brand,
    model,
    engine,
    category,
    title,
    tools_needed: tools,
    torque_specs: torques,
    steps: [...steps, source].map((instruction, i) => ({ step_number: i + 1, instruction, diagram: null })),
  };
}

const WHEEL_TOOLS = ["Wheel chock", "Wheel brace or socket set", "Torque wrench", "Jack", "Axle stands"];
const BELT_TOOLS = ["Socket set and ratchet", "Torque wrench VAG 1331 or equivalent", "Torque wrench adapter 3320 or equivalent", "New idler roller if needed", "New poly-V belt if needed"];

// The five A4 B8 guides also cover the S4 B8 because they share the 8K platform,
// fuse panels, alignment tables and brake line torque table in the pack.
const s4Guides = [
  guide(
    "audi-s4-b8-wheel-bolts-check-refit",
    "Audi", "S4", "3.0 TFSI (CCBA)", "Suspension & Steering",
    "Wheel bolts: check and refit (S4 B8)",
    WHEEL_TOOLS,
    ["Wheel bolts: 120 Nm (88.5 lb-ft)"],
    [
      "Park on level ground and set the parking brake. Chock the wheels that stay on the ground.",
      "Check each wheel bolt for damage or heavy corrosion. Replace any bolt that is stretched, cracked or badly rusted.",
      "Loosen each wheel bolt half a turn while the car is still on the ground.",
      "Raise the car and support it on axle stands. Remove the wheel bolts and the wheel.",
      "Clean the wheel mounting face and the hub face. Fit the wheel and hand-start all wheel bolts.",
      "Tighten the wheel bolts in a star pattern. Lower the car until the tyres touch the ground.",
      "Torque the wheel bolts to 120 Nm (88.5 lb-ft) in a star pattern.",
      "Re-check the wheel bolt torque after 50 to 100 km.",
      "The pack table lists 120 Nm for Audi models except RS 2 and RS 4 (type 8D). The S4 uses 120 Nm. Check the wheel and bolt type if your car has non-standard wheels.",
    ],
  ),
  guide(
    "audi-s4-b8-wheel-alignment-check-adjust",
    "Audi", "S4", "3.0 TFSI (CCBA)", "Suspension & Steering",
    "Wheel alignment: check and adjust (S4 B8)",
    ["Wheel alignment equipment", "Tyre pressure gauge", "Ride height gauge", "Torque wrench", "Spanners for the suspension adjusters"],
    [],
    [
      "Check the tyre sizes, tyre pressures and tread. Check the wheel bearings, ball joints, track rod ends and suspension for play. Repair any worn parts before you set the alignment.",
      "Find the suspension PR code on the build sticker or in the service book: 1BA standard, 1BB China City, 1BE or 1BD sport, 1BP steel spring allroad, 1BL electronic damping, 1BR heavy duty, 1BV S line sport.",
      "Put the car on a level alignment bay with the steering wheel centred. Use the normal load for your car. Run the alignment check.",
      "Front camber for 1BL: -1°5' ±23'. For 1BR: -30' ±23'. For 1BV: -1°13' ±23'. The maximum difference between the two sides is 30'.",
      "Front camber for right-hand-drive cars with standard 1BA chassis uses the ride height table. The pack lists -43' at 391 mm height and ±23'. Each 1 mm more height changes the value by +1' (less negative). Each 1 mm less height changes it by -1' (more negative). The height difference left to right must be 10 mm or less.",
      "Front toe per wheel: adjustment value +10' ±5'. Control value +10' ±7'.",
      "Front toe-out angle at 20 degrees: 1°49' ±30'.",
      "Front steering angle at full lock: outer wheel 33°12' (+1°30' / -2°). Inner wheel 39°36' (+1°30' / -2°).",
      "Rear camber for 1BA, 1BB, 1BE/1BD, 1BP, 1BL, 1BR and 1BV: -1°20' ±25'. The maximum difference between the two sides is 30'.",
      "Rear toe per wheel: +10' ±5'. The maximum deviation in the direction of travel is 10'.",
      "Adjust only with correct alignment equipment. Tighten the adjuster bolts to the workshop torque for your car, then run the alignment check again.",
    ],
  ),
  guide(
    "audi-s4-b8-brake-lines-hydraulic-unit",
    "Audi", "S4", "3.0 TFSI (CCBA)", "Brakes",
    "Brake lines to hydraulic unit: check and refit (S4 B8)",
    ["Flare nut wrench", "Brake fluid", "Drain tray", "Clean cloth", "Torque wrench", "Brake cleaner"],
    ["Brake lines to hydraulic unit: 14 Nm (10.3 lb-ft)"],
    [
      "Park on level ground and set the parking brake. Wear eye protection. Brake fluid can damage paint, so put cloths around the work area.",
      "Clean around the hydraulic unit (ABS/ESP unit) and the brake line connections.",
      "Check each brake line to the hydraulic unit for rust, kinks, chafing and wet leaks. Check the line fittings for corrosion.",
      "If you remove a line, put a drain tray under the hydraulic unit. Loosen the flare nut with a flare nut wrench. Cap the open ports to keep dirt out.",
      "Fit a new brake line with the correct flare. Route it away from hot and moving parts, as the old line was.",
      "Tighten the brake line flare nuts to 14 Nm (10.3 lb-ft). Do not over-tighten.",
      "Top up the brake fluid. Bleed the brakes as the maker says. Press the brake pedal and check that it is firm.",
      "Check for leaks at the hydraulic unit and along the new line. Wash off spilled brake fluid with water.",
    ],
  ),
  guide(
    "audi-s4-b8-fuses-relays-location-check",
    "Audi", "S4", "3.0 TFSI (CCBA)", "Electrical",
    "Fuses and relays: location and check (S4 B8)",
    ["Fuse puller", "Test light or multimeter", "Torch", "Fuse map for your car", "Gloves"],
    [],
    [
      "Stop the engine and remove the key. Switch off the lights and other electrics. Do not put metal tools near the battery terminals.",
      "The pack lists these fuse panels: panel A on the battery positive terminal in the luggage compartment; panel B in the electronics box in the plenum chamber on the driver side; panel D below the front passenger instrument panel cover; panel F in the luggage compartment behind the right side trim (from model year 2010).",
      "Panel A: fuse SA1 is 110 A for the vehicle electrical system supply. Fuse SA2 is 110 A for the engine component supply. Fuse SA3 is 40 A, 50 A or 110 A for driving school, rental or council car options, or 80 A for the ABS fuses on right-hand-drive cars. The battery interrupt igniter N253 is also on this panel.",
      "Panel B single fuses: strip fuse S39 is 60 A for the glow plugs on 4-cylinder diesel engines, or 80 A on 6-cylinder diesel engines. Fuse S130 is 50 A for the secondary air pump on 6-cylinder petrol engines.",
      "Panel B fuse carrier ST1: SB1 15 A for the transmission control module and DSG mechatronic; SB2 5 A for the oil level thermal sensor; SB3 5 A for the engine control module and mass air flow sensor; SB4 5 A for the engine control module; SB5 10 A to 20 A for engine sensors and valves; SB6 15 A for the engine control module; SB10 15 A for the oxygen sensor heaters; SB11 5 A for the coolant fan control module; SB12 5 A for the mass air flow sensor and DSG mechatronic.",
      "Panel D has fuse carriers ST1 and ST2 and the 46-pin CAN connector T46s. Panel F has fuse carriers ST1 to ST5. The pack lists SF2 30 A for the tyre pressure monitoring module and rear lid control module. Use the fuse map for your model year to find each circuit.",
      "Pull the fuse with a fuse puller. Look for a broken metal strip. Check it with a multimeter on continuity if it looks intact. Fit a new fuse with the same rating only. Never fit a fuse with a higher rating.",
      "Check the plenum chamber and fuse boxes for water, damp and corrosion. Check the wires near each panel for chafing or damage.",
      "Fuse colours in the pack: 5 A beige, 7.5 A brown, 10 A red, 15 A blue, 20 A yellow, 25 A white, 30 A green, 35 A green-blue.",
      "If a new fuse blows again, find the short circuit before you fit another fuse. If no fuse is blown, check the relay and power supply with the wiring diagram for your model year.",
    ],
  ),
  guide(
    "audi-s4-b8-cooling-fan-fuses-power-check",
    "Audi", "S4", "3.0 TFSI (CCBA)", "Cooling & HVAC",
    "Cooling fan fuses and power supply: check (S4 B8)",
    ["Fuse puller", "Multimeter", "Test light", "Wiring diagram for your model year"],
    [],
    [
      "Stop the engine and let the cooling system cool. Keep hands, tools and clothing away from the fan blades. The fan can start on its own.",
      "Open the bonnet. Find the terminal 30 wire junction 2 (TV22) and the battery jump start terminal (U6) in the engine compartment, at the centre plenum chamber.",
      "Check fuse S204 (fuse 1, terminal 30). It is 40 A for a 400 W coolant fan, or 60 A for a 600 W coolant fan.",
      "Check fuse S205 (fuse 2, terminal 30). It is 40 A for a 400 W fan on cars with the 1000 W fan control system.",
      "Check fuse SB11 (5 A) in fuse carrier ST1 on panel B in the electronics box. It supplies the coolant fan control module J293 or J671.",
      "Fit a new fuse with the same rating if a fuse is blown. Do not fit a higher rated fuse.",
      "If the fuses are good, check the fan connector for 12 V supply and good earth when the fan is requested. Check the control module wiring for damage or corrosion.",
      "Check the fan motor. If it is seized or does not turn when it has supply and earth, replace the fan. If supply is missing, find the break in the wiring with the wiring diagram for your model year.",
      "Run the engine until it reaches normal temperature. Check that the fan starts and stops as it should. Scan for fault codes.",
    ],
  ),
];

function beltGuide(id, model, engine, title, vinNote, beltNote, coverage) {
  return guide(
    id,
    "Audi", model, engine, "Engine & Timing",
    title,
    BELT_TOOLS,
    [],
    [
      "Let the engine cool fully. Open the bonnet and find the poly-V belt at the front of the engine.",
      "Check the poly-V belt for cracks, fraying, glazing, missing ribs, and oil or coolant contamination. Check that the belt runs centred on every pulley.",
      "Check the idler roller. Turn it by hand and feel for rough bearings, play or noise. Check it for damage.",
      "If the belt is not running correctly, or the idler roller is worn or damaged, replace the idler roller and the poly-V belt as a set.",
      beltNote,
      `The pack TSB covers ${coverage}. Check your VIN against this list and check your engine code.`,
      "Use torque wrench VAG 1331 or equivalent and torque wrench adapter 3320 or equivalent. Follow the workshop manual for the belt route, tensioner setting and torque values.",
      "Refit the belt in the correct route. Check the tensioner and pulleys. Run the engine and watch the belt run straight and quiet. Switch off and check again.",
      vinNote,
    ],
    SOURCE_BELT,
  );
}

const crossRefGuides = [
  beltGuide(
    "audi-s4-b8-poly-v-belt-idler-roller",
    "S4", "3.0 TFSI (CCBA)",
    "Poly-V belt and idler roller: check and replace (S4 3.0 TFSI)",
    "The pack TSB lists the 2011 S4 3.0 TFSI with VIN range 046073 to 081994. Check the VIN plate on your car.",
    "Parts for the 3.0 TFSI: idler roller 06E 903 341 A and poly-V belt 06E 903 137 Q. Fit only the part that matches your engine code.",
    "2011 S4 3.0 TFSI (VIN 046073 to 081994), 2011 S5 Cabriolet 3.0 TFSI, 2011 A6 Sedan 3.2 FSI, 2011 A6 Avant and Sedan 3.0 TFSI, and 2011 Q5 3.2 FSI",
  ),
  beltGuide(
    "audi-s5-b8-poly-v-belt-idler-roller",
    "S5", "3.0 TFSI (2011 Cabriolet)",
    "Poly-V belt and idler roller: check and replace (S5 3.0 TFSI, 2011)",
    "The pack TSB lists the 2011 S5 Cabriolet 3.0 TFSI with VIN range 005466 to 009221. Check the VIN plate on your car.",
    "Parts for the 3.0 TFSI: idler roller 06E 903 341 A and poly-V belt 06E 903 137 Q. Fit only the part that matches your engine code.",
    "2011 S5 Cabriolet 3.0 TFSI (VIN 005466 to 009221), 2011 S4 3.0 TFSI, 2011 A6 Sedan 3.2 FSI, 2011 A6 Avant and Sedan 3.0 TFSI, and 2011 Q5 3.2 FSI",
  ),
  beltGuide(
    "audi-a6-c7-poly-v-belt-idler-roller",
    "A6", "3.0 TFSI / 3.2 FSI (2011)",
    "Poly-V belt and idler roller: check and replace (A6, 2011)",
    "The pack TSB lists the 2011 A6 Sedan 3.2 FSI with VIN range 025273 to 043503, and the 2011 A6 Avant and Sedan 3.0 TFSI with VIN range 025215 to 045531. Check the VIN plate on your car.",
    "Parts: idler roller 06E 903 341 A. Poly-V belt 06E 903 137 Q for the 3.0 TFSI. Poly-V belt 06E 903 137 AC for the 3.2 FSI. Fit only the part that matches your engine code.",
    "2011 A6 Sedan 3.2 FSI (VIN 025273 to 043503), 2011 A6 Avant and Sedan 3.0 TFSI (VIN 025215 to 045531), 2011 S4 3.0 TFSI, 2011 S5 Cabriolet 3.0 TFSI and 2011 Q5 3.2 FSI",
  ),
  beltGuide(
    "audi-a6-avant-c7-poly-v-belt-idler-roller",
    "A6 Avant", "3.0 TFSI / 3.2 FSI (2011)",
    "Poly-V belt and idler roller: check and replace (A6 Avant, 2011)",
    "The pack TSB lists the 2011 A6 Avant and Sedan 3.0 TFSI with VIN range 025215 to 045531, and the 2011 A6 Sedan 3.2 FSI with VIN range 025273 to 043503. Check the VIN plate on your car.",
    "Parts: idler roller 06E 903 341 A. Poly-V belt 06E 903 137 Q for the 3.0 TFSI. Poly-V belt 06E 903 137 AC for the 3.2 FSI. Fit only the part that matches your engine code.",
    "2011 A6 Avant and Sedan 3.0 TFSI (VIN 025215 to 045531), 2011 A6 Sedan 3.2 FSI (VIN 025273 to 043503), 2011 S4 3.0 TFSI, 2011 S5 Cabriolet 3.0 TFSI and 2011 Q5 3.2 FSI",
  ),
  beltGuide(
    "audi-q5-8r-poly-v-belt-idler-roller",
    "Q5", "3.2 FSI (2011)",
    "Poly-V belt and idler roller: check and replace (Q5 3.2 FSI, 2011)",
    "The pack TSB lists the 2011 Q5 3.2 FSI with VIN range 032879 to 049927. Check the VIN plate on your car.",
    "Parts for the 3.2 FSI: idler roller 06E 903 341 A and poly-V belt 06E 903 137 AC. Fit only the part that matches your engine code.",
    "2011 Q5 3.2 FSI (VIN 032879 to 049927), 2011 S4 3.0 TFSI, 2011 S5 Cabriolet 3.0 TFSI, 2011 A6 Sedan 3.2 FSI, and 2011 A6 Avant and Sedan 3.0 TFSI",
  ),
];

const guides = [...s4Guides, ...crossRefGuides];
const headers = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };

async function main() {
  let ok = 0, failed = 0;
  for (const row of guides) {
    const res = await fetch(`${U}/rest/v1/repair_guides?on_conflict=id`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(row),
    });
    if (res.ok) {
      ok++;
      console.log("upserted", row.id);
    } else {
      failed++;
      console.error("failed", row.id, res.status, (await res.text()).slice(0, 200));
    }
  }
  console.log(JSON.stringify({ ok, failed, total: guides.length }));
  if (failed) process.exit(1);
}
main().catch(err => { console.error(err); process.exit(1); });
