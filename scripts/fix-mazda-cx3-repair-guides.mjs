#!/usr/bin/env node
// Replace the raw Mazda CX-3 workshop manual sheets in public.repair_guides
// with clear, step-by-step CX-3 (DK, 2015-2021) repair guides.
// The old rows were PDF text dumps (technical data, DTC tables, "Show _").
// Needs SUPABASE_SERVICE_ROLE_KEY.
// Usage: node scripts/fix-mazda-cx3-repair-guides.mjs [--dry]
const U = "https://mgluitlhxwygauyseqeb.supabase.co";
const K = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
const DRY = process.argv.includes("--dry");
const H = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };

const steps = arr => arr.map((instruction, i) => ({ step_number: i + 1, instruction, diagram: null }));
const guide = (id, engine, category, title, tools, torque, lines) => ({
  id: `abb-cx3-${id}`, brand: "Mazda", model: "CX-3", engine, category, title,
  tools_needed: tools, torque_specs: torque, steps: steps(lines),
});

const GUIDES = [
  guide("oil-petrol", "2.0 SKYACTIV-G petrol", "Engine & Timing",
    "Engine oil and filter change - 2.0 SKYACTIV-G petrol (2015-2021)",
    ["Drain pan", "Socket set", "Torque wrench", "Oil filter wrench", "Funnel", "New crush washer", "New oil filter", "Jack", "Axle stands"],
    ["Engine oil drain plug: 30-41 N·m (22-30 lb-ft)", "Oil filter: 12-16 N·m"],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. This guide covers the 2.0 SKYACTIV-G petrol engine. Check the engine code before you start.",
      "Use SAE 0W-20 engine oil. The capacity is 4.2 L with a new oil filter, or 4.0 L without a filter change.",
      "Park on level ground. Run the engine for 2 minutes, switch it off, and wait 10 minutes. Set the parking brake and chock the rear wheels.",
      "Raise the front of the car and support it on axle stands. Remove the engine undershield if one is fitted.",
      "Place the drain pan under the sump. Remove the oil drain plug and let the oil drain fully. Move the pan under the oil filter.",
      "Remove the old oil filter with the filter wrench. Wipe the filter seat clean. Apply a thin film of new oil to the gasket of the new filter.",
      "Fit the new oil filter. Turn it by hand until the gasket touches the seat, then turn it about three quarters of a turn more. If you use a torque wrench, the workshop value is 12-16 N·m.",
      "Fit a new crush washer and refit the drain plug. Tighten it to 30-41 N·m (22-30 lb-ft).",
      "Fill the engine with 0W-20 oil. Add 4.0 L first, then check the dipstick. Do not overfill.",
      "Run the engine for 1 minute. Check for leaks at the drain plug and the filter. Stop the engine, wait 5 minutes, then set the level to the full mark on the dipstick.",
      "Reset the service indicator. The normal European service interval is 12,500 miles or 12 months. Check the oil level again after the first drive.",
      "Take the old oil and filter to a recycling point. Oil grade and capacity: Mazda CX-3 2017 owner's manual. Torque values: Mazda CX-3 workshop data.",
    ]),

  guide("oil-diesel", "1.5 SKYACTIV-D diesel", "Engine & Timing",
    "Engine oil and filter change - 1.5 SKYACTIV-D diesel (2015-2021)",
    ["Drain pan", "Socket set", "Torque wrench", "Oil filter wrench", "Funnel", "New crush washer", "New oil filter", "Jack", "Axle stands"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. This guide covers the 1.5 SKYACTIV-D diesel engine. Check the engine code before you start.",
      "Use 0W-30 low-SAPS engine oil of ACEA C3 quality for cars with a diesel particulate filter (DPF). Do not use a different oil type; it can block the DPF.",
      "The oil capacity is 5.1 L with a new filter, or 4.7 L without a filter change. The normal European service interval is 12,500 miles or 12 months.",
      "Park on level ground. Run the engine for 2 minutes, switch it off, and wait 10 minutes. Set the parking brake and chock the rear wheels.",
      "Raise the front of the car and support it on axle stands. Remove the engine undershield if one is fitted.",
      "Place the drain pan under the sump. Remove the oil drain plug and let the oil drain fully. Move the pan under the oil filter.",
      "Remove the old oil filter or filter cartridge as fitted. Fit the new filter and new seals. Tighten the filter housing to the workshop manual value.",
      "Fit a new crush washer and refit the drain plug. Tighten it to the value in the workshop manual for your engine.",
      "Fill the engine with the correct 0W-30 oil. Add 4.5 L first, then check the dipstick. Do not overfill.",
      "Run the engine for 1 minute. Check for leaks at the drain plug and filter. Stop the engine, wait 5 minutes, then set the level to the full mark on the dipstick.",
      "Reset the service indicator. Check the oil level again after the first drive.",
      "Take the old oil and filter to a recycling point. Check the handbook for the oil specification and service interval for your market.",
    ]),

  guide("engine-air-filter", "All engines", "Service & Filters",
    "Engine air filter replacement (2015-2021)",
    ["Screwdriver or socket set", "New engine air filter", "Clean cloth"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. This guide fits petrol and diesel engines. Check the part number for your engine code.",
      "Park on level ground and switch off the engine. Wait for the engine bay to cool.",
      "Open the bonnet. Find the air filter housing in the engine bay. It is a plastic box joined to a large air hose on the engine.",
      "Release the clips or screws that hold the lid of the air filter housing. Lift the lid and move it to one side.",
      "Lift out the old filter. Note which way it sits in the housing.",
      "Wipe the inside of the housing with a clean cloth. Do not let dirt fall into the air intake.",
      "Fit the new filter in the same position. Check that the seal sits flat all the way round.",
      "Refit the lid. Close all clips or tighten the screws. Check that the air hose is still connected.",
      "Start the engine and listen for air leaks. Check that no warning light stays on.",
      "Check the filter again after 1,000 km (600 miles). Replace it sooner if you drive on dusty roads.",
    ]),

  guide("cabin-filter", "All engines", "Body & Interior",
    "Cabin air filter replacement (2015-2021)",
    ["Trim tool or flat screwdriver", "New cabin air filter", "Clean cloth"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. The cabin air filter is behind the glove box.",
      "Switch off the engine and wait a few minutes.",
      "Open the glove box. Empty it so that nothing falls out.",
      "Squeeze the sides of the glove box inward to release the stops, then lower the box. If a damper arm is fitted on the side, release it.",
      "Find the rectangular filter cover behind the glove box. Press the tabs and pull the cover off.",
      "Slide the old filter out. Note the airflow arrow on the side of the filter.",
      "Clean the filter slot with a clean cloth. Fit the new filter with the airflow arrow pointing the same way as the old filter.",
      "Refit the cover until the tabs click. Refit the glove box and check that it opens and closes smoothly.",
      "Run the blower at each speed and check for rattles or bad smells.",
      "Replace the cabin filter about once a year, or sooner if you drive in dusty traffic.",
    ]),

  guide("spark-plugs", "2.0 SKYACTIV-G petrol", "Engine & Timing",
    "Spark plug replacement - SKYACTIV-G petrol (2015-2021)",
    ["Spark plug socket", "Torque wrench", "Ratchet and extension", "Compressed air or brush", "New iridium spark plugs"],
    ["Spark plugs: 15-20 N·m", "Ignition coil bolts: 8-11 N·m"],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. This guide covers the 2.0 SKYACTIV-G petrol engine only.",
      "Use Mazda Genuine spark plugs PE5R-18-110 or PE5S-18-110. The engine has four spark plugs.",
      "Wait until the engine is cold. Park on level ground and switch off the engine.",
      "Open the bonnet. Remove the engine cover if one is fitted.",
      "Clean the area around the ignition coils with compressed air or a brush. Do not let dirt fall into the spark plug wells.",
      "Disconnect the ignition coil connectors. Remove the coil retaining bolts and pull each coil straight out.",
      "Remove each spark plug with a spark plug socket. Keep the plugs in order so that you can compare them.",
      "Check the new plugs. Genuine iridium plugs come with the gap set. Do not adjust the gap, and do not clean the plug tip with a wire brush.",
      "Hand-fit each new plug. Turn it by hand until it touches the seat. Tighten it with a torque wrench to 15-20 N·m. Do not overtighten.",
      "Fit the ignition coils and tighten the coil bolts to 8-11 N·m. Reconnect the connectors until they click.",
      "Refit the engine cover. Start the engine and check that it runs smoothly and that no warning light stays on.",
      "Plug numbers: Mazda CX-3 2017 owner's manual. Torque values: Mazda CX-3 workshop data.",
    ]),

  guide("front-brakes", "All engines", "Brakes",
    "Front brake pads and discs - check and replacement (2015-2021)",
    ["Socket set", "Torque wrench", "Brake cleaner", "Jack", "Axle stands", "Wheel chock", "Piston retractor tool", "New brake pads", "New discs if worn", "Wire or bungee cord"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. Check the brake size and caliper type before you order parts.",
      "Park on level ground. Set the parking brake and chock the rear wheels. Loosen the front wheel nuts half a turn while the car is on the ground.",
      "Raise the front of the car and support it on axle stands. Remove the front wheels.",
      "Check the front disc thickness with a micrometer. The minimum front disc thickness is 20.0 mm. Check the disc runout; the limit is 0.04 mm.",
      "Check the front brake pads. The minimum pad thickness is 2.0 mm. Replace the pads if they are at or below this limit.",
      "Remove the caliper guide pin bolts. Lift the caliper off the disc and hang it on the strut with a wire. Do not let it hang on the brake hose.",
      "Remove the caliper bracket bolts and lift off the disc. If the disc is worn below the limit or has deep scores, fit a new disc. Clean the hub face.",
      "Remove the old pads and clips. Clean the caliper and bracket with brake cleaner. Do not use compressed air near the piston dust seal.",
      "Retract the caliper piston with the retractor tool. Fit the new pads, clips and anti-squeal shims if fitted. Fit the disc and bracket. Tighten the bracket bolts to the workshop manual value.",
      "Refit the caliper and guide pins. Tighten the guide pins to the workshop manual value. Check that the caliper slides freely.",
      "Refit the wheels and lower the car. Tighten the wheel nuts to 108-147 N·m (80-108 lb-ft) in a star pattern.",
      "Press the brake pedal several times until it feels firm. Check the brake fluid level. Bed in the new pads with light braking for the first 200 km (125 miles).",
      "After the test drive, check the brake pedal and the fluid level again. Wear limits: Mazda CX-3 workshop data. Torque values: check the workshop manual for your caliper type.",
    ]),

  guide("rear-brakes", "All engines", "Brakes",
    "Rear brake pads, discs and drums - check (2015-2021)",
    ["Socket set", "Torque wrench", "Brake cleaner", "Jack", "Axle stands", "Wheel chock", "Clean cloth"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. The CX-3 may have rear disc brakes or rear drum brakes. Check your car before you start.",
      "Park on level ground. Set the parking brake and chock the front wheels. Loosen the rear wheel nuts half a turn while the car is on the ground.",
      "Raise the rear axle and support it on axle stands. Remove the rear wheels.",
      "Cars with rear discs: check the pads and discs for wear, scores and rust. Check the caliper for fluid leaks and check that the guide pins move freely.",
      "Cars with rear drums: remove the drum. Check the brake shoe lining and the drum surface. Check the wheel cylinder for fluid leaks.",
      "Clean brake dust from the parts with brake cleaner. Do not blow dust into the air with compressed air.",
      "Check the handbrake lever travel. Adjust the rear brakes if the handbrake feels loose. Check that the handbrake holds the car on a slope.",
      "If you fit new rear pads or shoes, retract the caliper piston or adjust the shoes carefully. Do not damage the dust seal.",
      "Refit the wheels and lower the car. Tighten the wheel nuts to 108-147 N·m (80-108 lb-ft) in a star pattern.",
      "Press the brake pedal several times until it feels firm. Check the brake fluid level.",
      "Check the rear brakes again after the first drive. If you are not sure how to adjust the rear brakes, ask a garage to check them.",
    ]),

  guide("brake-fluid", "All engines", "Brakes",
    "Brake fluid - check and renewal (2015-2021)",
    ["Gravity bleed kit or pressure bleeder", "Brake fluid DOT-3 or DOT-4", "Clean cloth", "Wheel chock", "Jack", "Axle stands", "Spanner set"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. Use only fresh brake fluid of type DOT-3 or DOT-4 (SAE J1703 or FMVSS 116).",
      "Park on level ground. Clean the area around the brake fluid reservoir cap and open the cap.",
      "Check the fluid level. It should be between the MIN and MAX marks. If it is low, check the brakes for leaks before you add fluid.",
      "If the fluid is dark or more than 2 years old, renew it. Brake fluid takes in water from the air, which can damage the brake system.",
      "For a full change, raise and support the car on axle stands. Start at the wheel farthest from the master cylinder, then move closer to it.",
      "Connect a clear bleed tube to the bleed screw and put the other end in a jar of clean brake fluid. Open the screw one half turn.",
      "Press the brake pedal slowly. Keep the reservoir topped up so that air does not enter the system. Close the screw when the fluid runs clear with no air bubbles.",
      "Repeat at each wheel in the correct order. Top up the reservoir to the MAX mark and refit the cap.",
      "Check the brake pedal. The brake pedal height is about 104 mm, and the free play is 0.0-5.4 mm.",
      "Check for leaks at each bleed screw. Wash any split fluid off the paint with water.",
      "Test the brakes slowly in a safe place before you drive on the road. Brake fluid type and pedal values: Mazda CX-3 workshop data.",
    ]),

  guide("coolant", "All engines", "Cooling & HVAC",
    "Coolant - check and renewal (FL-22, 2015-2021)",
    ["Drain pan", "Socket set", "Funnel", "Mazda FL-22 premixed coolant", "Clean cloth"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. Use Mazda FL-22 type coolant only. Do not mix it with other coolant types.",
      "Never open the radiator or coolant reservoir cap when the engine is hot. Wait until the engine is cold.",
      "Open the bonnet and find the coolant reservoir. Check that the level is between the MIN and MAX marks.",
      "For a top-up, add premixed FL-22 coolant to the MAX mark.",
      "For a full change, put a drain pan under the radiator. Remove the reservoir cap, then open the radiator drain plug and drain the coolant.",
      "The coolant capacity is about 6.6 L for European models. Other markets list about 6.7-6.8 L. Check the handbook for your car.",
      "Close the drain plug. Fill the radiator and the reservoir with premixed FL-22 coolant.",
      "Run the engine with the heater set to hot until the radiator fan comes on. Keep the reservoir topped up. Do not open the cap while the engine is hot.",
      "Stop the engine and let it cool. Check the level and add coolant if needed.",
      "Take the old coolant to a recycling point. Do not pour it on the ground. Coolant type and capacity: Mazda CX-3 owner's manual.",
    ]),

  guide("wheels-tyres", "All engines", "Suspension & Steering",
    "Wheel removal, tyre rotation and wheel nut torque (2015-2021)",
    ["Socket set", "Torque wrench", "Jack", "Axle stands", "Wheel chock", "Tyre pressure gauge"],
    ["Wheel nuts: 108-147 N·m (80-108 lb-ft)"],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. This guide fits steel and alloy wheels.",
      "Park on level ground. Set the parking brake and chock the wheels that stay on the ground.",
      "Loosen each wheel nut half a turn with the wheel still on the ground.",
      "Raise the car with a jack at the correct jack point. Support it on axle stands before any part of your body goes under the car.",
      "Remove the wheel nuts in a star pattern. Lift the wheel off the hub.",
      "Check the tyre for cuts, bulges and uneven wear. Check the tread depth and the date code. Check the pressure when the tyre is cold.",
      "Replace tyres at the legal tread limit of 1.6 mm. A tread depth of 3 mm gives better grip in wet weather.",
      "Clean the wheel and hub faces. Fit the wheel and hand-tighten the wheel nuts in a star pattern.",
      "Lower the car until the tyres just touch the ground. Tighten the wheel nuts to 108-147 N·m (80-108 lb-ft) in a star pattern with a torque wrench.",
      "For a tyre rotation, swap the front and rear wheels on the same side, or follow the direction arrows on the tyres. Check the tyre pressures.",
      "Check the wheel nut torque again after 50-100 km (30-60 miles). Wheel nut torque: Mazda CX-3 2017 owner's manual.",
    ]),

  guide("battery", "All engines", "Electrical",
    "Battery - check and replacement (2015-2021)",
    ["Spanner set", "Battery terminal brush", "Battery tester", "Protective gloves and glasses", "New battery of the same size and type"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. The standard battery is 12V 60Ah/20HR or 12V 65Ah/20HR depending on equipment.",
      "Switch off the engine, lights and all electrical loads. Remove the key.",
      "Wear gloves and eye protection. Batteries give off explosive gas.",
      "Disconnect the negative (earth) cable first. Then disconnect the positive (red) cable.",
      "Remove the battery hold-down bracket. Lift the battery out with both hands and keep it level.",
      "Clean the battery tray and terminals with a terminal brush. Check the cables for cracks and corrosion.",
      "Fit the new battery in the same position. Refit the hold-down bracket and tighten it.",
      "Connect the positive (red) cable first. Then connect the negative (earth) cable. Tighten the terminals. Do not over-tighten the battery posts.",
      "Check the battery voltage. A charged battery reads about 12.6 V with the engine off.",
      "Start the engine and check that the charging warning light is off. Reset the clock, radio presets and any window settings.",
      "Cars with i-stop or i-ELOOP have a battery sensor. Use a battery of the same type and capacity. Ask a Mazda dealer if you are not sure.",
      "Battery size and type: Mazda CX-3 2017 owner's manual.",
    ]),

  guide("bulbs", "All engines", "Electrical",
    "Bulb types and replacement (2015-2021)",
    ["Screwdriver set", "Trim tool", "Replacement bulb of the same type and wattage", "Clean cloth"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. Check the bulb type in this guide and in your handbook.",
      "Bulb types from the CX-3 manual: halogen headlight high/low: 60/55 W (2 bulbs); parking/running light: W21/5W; front turn light: WY21W; rear turn light: WY21W; brake/tail light: W21/5W; reverse light: W16W; rear fog light: W21W; number plate light: W5W.",
      "LED lamps: cars with adaptive LED headlights have sealed LED headlight units. The high-mount brake light and some other LED lamps are also sealed. If an LED fails, replace the light unit. Do not try to replace the LED on its own.",
      "Switch off the lights and the engine. Let a hot bulb cool before you touch it.",
      "Open the bonnet, tailgate or bulb access cover. Use a trim tool to remove any cover and keep the screws safe.",
      "Release the bulb holder or twist the socket to remove it. Pull the bulb straight out. Do not twist halogen glass bulbs.",
      "Fit the new bulb of the same type and wattage. Do not touch the glass of a halogen bulb. Hold it with a clean cloth.",
      "Refit the socket and the cover. Check that the bulb lights and that the beam pattern is correct. Have the headlights adjusted if needed.",
      "Check all lights: headlights high and low, sidelights, indicators, brake lights, reverse light, fog lights and number plate light.",
      "If a bulb keeps failing, check the holder and wiring for water or corrosion. Bulb types: Mazda CX-3 workshop data.",
    ]),

  guide("suspension-steering", "All engines", "Suspension & Steering",
    "Suspension and steering check (2015-2021)",
    ["Jack", "Axle stands", "Wheel chock", "Pry bar", "Tyre pressure gauge"],
    [],
    [
      "Model years: 2015-2021 Mazda CX-3 (DK), including 2017. Use this guide to check the suspension and steering for wear.",
      "Park on level ground. Check the tyre pressures and look for uneven tyre wear.",
      "Raise the car and support it on axle stands. Check each wheel bearing for play. The maximum wheel bearing play is 0.05 mm.",
      "Check the ball joint dust boots for cracks and grease leaks. Check the front lower arm ball joints for play.",
      "Check the front stabilizer control link ball joints for play and damaged boots.",
      "Check the tie-rod ends and the track rod boots. Check the steering rack for leaks and damaged gaiters.",
      "Check the shock absorbers and springs for leaks, cracks and damage. Check the suspension arms and subframe bolts for play.",
      "Lower the car to the ground. With the engine running, turn the steering wheel from side to side. Steering wheel play should be within 0-30 mm.",
      "If you hear a knock, feel a pull to one side or find vague steering, have a garage check the car.",
      "Have the wheel alignment checked after any suspension or steering work. Wheel bearing and steering values: Mazda CX-3 workshop data.",
    ]),
];

if (DRY) {
  console.log(JSON.stringify({ guides: GUIDES.length, ids: GUIDES.map(g => g.id) }, null, 2));
  process.exit(0);
}
if (!K) { console.error("SUPABASE_SERVICE_ROLE_KEY is required."); process.exit(1); }

async function listCx3() {
  const res = await fetch(`${U}/rest/v1/repair_guides?select=id,title&brand=eq.Mazda&model=eq.CX-3`, { headers: H });
  if (!res.ok) throw new Error("list failed " + res.status + " " + (await res.text()).slice(0, 200));
  return res.json();
}

const oldRows = (await listCx3()).filter(r => r.id.startsWith("mazda-"));
console.log(JSON.stringify({ oldCx3Guides: oldRows.length }));
if (oldRows.length) {
  const ids = oldRows.map(r => r.id).join(",");
  const res = await fetch(`${U}/rest/v1/repair_guides?id=in.(${ids})`, { method: "DELETE", headers: H });
  if (!res.ok) { console.error("delete failed", res.status, (await res.text()).slice(0, 300)); process.exit(1); }
}

const res = await fetch(`${U}/rest/v1/repair_guides?on_conflict=id`, {
  method: "POST",
  headers: { ...H, Prefer: "resolution=merge-duplicates" },
  body: JSON.stringify(GUIDES),
});
if (!res.ok) { console.error("upsert failed", res.status, (await res.text()).slice(0, 300)); process.exit(1); }

const nowRows = await listCx3();
console.log(JSON.stringify({ deleted: oldRows.length, inserted: GUIDES.length, cx3Now: nowRows.length, titles: nowRows.map(r => r.title) }, null, 2));
