#!/usr/bin/env node
// Add Volkswagen repair guides to the public.repair_guides library.
// Guide data comes from the open AutoTools oil/torque specs and Servlog
// maintenance schedules already stored in data/ (checked 2027-01-01).
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
// Usage: node scripts/seed-vw-guides.mjs
const U = (process.env.SUPABASE_URL || "").replace(/\s+/g, "").replace(/\/+$/, "") || "https://mgluitlhxwygauyseqeb.supabase.co";
const K = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
if (!K) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is required.");
  process.exit(1);
}

const SOURCE_STEP = "Source: AutoTools public API oil and torque specs (autotools.brightcoding.dev), checked 2027-01-01. Check the engine code and manual for your exact model year.";
const SOURCE_OIL_DRAIN_TSI = "Source: AutoTools public API torque specs (autotools.brightcoding.dev), checked 2027-01-01. The oil drain plug torque row covers VW 1.4 to 2.0 TSI engines. The open oil data has no oil amount or filter row for this model, so use the owner's manual for the amount and filter type. Check the engine code and manual for your exact model year.";
const SOURCE_OIL_DRAIN_TDI = "Source: AutoTools public API torque specs (autotools.brightcoding.dev), checked 2027-01-01. The oil drain plug torque row covers VW 1.6 and 2.0 TDI engines. The open oil data has no oil amount or filter row for this model, so use the owner's manual for the amount and oil grade. Check the engine code and manual for your exact model year.";
const SOURCE_SPARK_PLUGS = "Source: AutoTools public API torque specs (autotools.brightcoding.dev), checked 2027-01-01. The spark plug torque row covers VW 1.4 TSI and 1.8 TSI engines. Check the engine code, plug type and manual for your exact model year.";
const SOURCE_TIGUAN_OIL = "Source: AutoTools public API torque specs (autotools.brightcoding.dev) and Servlog open maintenance schedules (servlog.app, CC BY 4.0), checked 2027-01-01. The oil drain plug torque row covers VW 1.4 to 2.0 TSI engines. The service schedule row covers the 2018-2024 Tiguan 2.0 TSI. The open oil data has no oil amount row for the Tiguan, so use the owner's manual for the amount. Check the engine code and manual for your exact model year.";
const SOURCE_TIGUAN_SCHEDULE = "Source: Servlog open maintenance schedules (servlog.app, CC BY 4.0), checked 2027-01-01. The schedule is for the 2018-2024 Tiguan with the 2.0 TSI engine. UK service books can differ. Check your service book and engine code.";

function guide(id, brand, model, engine, category, title, tools, torques, steps, source = SOURCE_STEP) {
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

const OIL_TOOLS = ["Drain pan", "Socket set", "Torque wrench", "Oil filter wrench", "Funnel", "New crush washer", "New oil filter"];
const WHEEL_TOOLS = ["Wheel chock", "Wheel brace or socket set", "Torque wrench", "Jack", "Axle stands"];

const guides = [
  guide(
    "volkswagen-golf-2-0-tdi-engine-oil-filter",
    "Volkswagen", "Golf", "2.0 TDI", "Engine & Timing",
    "Engine oil and filter change (2.0 TDI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new VW 06L115562 or MANN W712/95 filter and tighten it as the filter maker says.",
      "Fill with 4.7 L of 5W-30 engine oil that meets VW 507 00.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
      "The source data lists a 15,000 km oil service interval. Follow the service display for your car.",
    ],
  ),
  guide(
    "volkswagen-golf-1-4-1-5-tsi-engine-oil-filter",
    "Volkswagen", "Golf", "1.4 TSI / 1.5 TSI", "Engine & Timing",
    "Engine oil and filter change (1.4 TSI / 1.5 TSI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new VW 06L115562 or MANN W712/95 filter and tighten it as the filter maker says.",
      "Fill with 4.2 L of 0W-20 or 5W-30 engine oil that meets VW 508 00 or VW 507 00.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
      "The source oil row covers Golf and Jetta with these engines. It lists a 15,000 km oil service interval. Check your service display and engine code.",
    ],
  ),
  guide(
    "volkswagen-passat-1-4-2-0-tsi-engine-oil-filter",
    "Volkswagen", "Passat", "1.4 TSI / 2.0 TSI", "Engine & Timing",
    "Engine oil and filter change (1.4 TSI / 2.0 TSI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new VW 06K115562 or MANN HU712/95x filter and tighten it as the filter maker says.",
      "Fill with 4.6 L of 0W-20 or 5W-30 engine oil that meets VW 508 00 or VW 507 00.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
      "The source data lists a 15,000 km oil service interval. Follow the service display for your car.",
    ],
  ),
  guide(
    "volkswagen-jetta-1-4-1-5-tsi-engine-oil-filter",
    "Volkswagen", "Jetta", "1.4 TSI / 1.5 TSI", "Engine & Timing",
    "Engine oil and filter change (1.4 TSI / 1.5 TSI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new VW 06L115562 or MANN W712/95 filter and tighten it as the filter maker says.",
      "Fill with 4.2 L of 0W-20 or 5W-30 engine oil that meets VW 508 00 or VW 507 00.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
      "The source oil row covers Golf and Jetta with these engines. It lists a 15,000 km oil service interval. Check your service display and engine code.",
    ],
  ),
  guide(
    "volkswagen-golf-wheel-bolts-check-refit",
    "Volkswagen", "Golf", "All engines", "Suspension & Steering",
    "Wheel bolts: check and refit",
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
      "Re-check the wheel bolt torque after 50 to 100 km. The source torque row covers Golf, Jetta and Passat.",
    ],
  ),
  guide(
    "volkswagen-passat-wheel-bolts-check-refit",
    "Volkswagen", "Passat", "All engines", "Suspension & Steering",
    "Wheel bolts: check and refit",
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
      "Re-check the wheel bolt torque after 50 to 100 km. The source torque row covers Golf, Jetta and Passat.",
    ],
  ),
  guide(
    "volkswagen-golf-front-brake-pads-discs-inspection",
    "Volkswagen", "Golf", "All engines", "Brakes",
    "Front brake pads and discs: inspection",
    ["Jack", "Axle stands", "Wheel brace or socket set", "Torque wrench", "Brake cleaner", "Wire brush", "Vernier caliper or ruler"],
    ["Caliper bracket bolts: 125 Nm (92.2 lb-ft), only if you remove the bracket"],
    [
      "Park on level ground and set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Remove the front wheels. Clean dust from the brake caliper and pads with brake cleaner. Do not breathe the dust.",
      "Check the brake pad friction material on both sides of each disc. Find the thinnest pad. Renew the pads if the material is near the wear limit or uneven.",
      "Check each brake disc face for deep grooves, cracks, blue heat spots or heavy rust. Measure the disc thickness and compare it with the minimum marked on the disc or given in the manual.",
      "Check the caliper for leaks and the piston dust seal for damage. Check that the caliper slides move freely.",
      "If you removed the caliper bracket, clean the threads and refit the bracket bolts. Torque the caliper bracket bolts to 125 Nm (92.2 lb-ft).",
      "Refit the wheels and hand-tighten the wheel bolts. Lower the car and torque the wheel bolts to 120 Nm (88.5 lb-ft) in a star pattern.",
      "Press the brake pedal a few times before you move the car. Check the brake fluid level.",
    ],
  ),
  guide(
    "volkswagen-golf-1-4-1-8-tsi-spark-plugs",
    "Volkswagen", "Golf", "1.4 TSI / 1.8 TSI", "Engine & Timing",
    "Spark plugs: replacement",
    ["Spark plug socket", "Ratchet and extension", "Torque wrench", "Compressed air or brush", "New spark plugs"],
    ["Spark plugs: 25 Nm (18.4 lb-ft)"],
    [
      "Let the engine cool fully. Remove the engine cover if it blocks the ignition coils.",
      "Disconnect the ignition coil plugs. Remove the ignition coils and keep them in cylinder order.",
      "Clean around each spark plug hole with compressed air or a brush so dirt does not fall into the cylinder.",
      "Remove the old spark plugs. Check the new plugs for the correct type and gap for your engine code.",
      "Fit the new spark plugs by hand to avoid cross-threading. Torque each spark plug to 25 Nm (18.4 lb-ft). Do not over-tighten.",
      "Refit the ignition coils and connect their plugs. Refit the engine cover.",
      "Run the engine and check for a smooth idle. Scan for fault codes if a warning light stays on.",
      "Check the service schedule for your engine code. The source data lists this torque for VW 1.4 TSI and 1.8 TSI engines.",
    ],
  ),
  guide(
    "volkswagen-golf-front-hub-bearing-nut-check",
    "Volkswagen", "Golf", "All engines", "Suspension & Steering",
    "Front wheel bearing and hub nut: check",
    ["Jack", "Axle stands", "Wheel brace or socket set", "Torque wrench", "Large socket for the hub nut", "New hub nut if the maker specifies"],
    ["Front hub / bearing nut: 200 Nm (147.5 lb-ft)"],
    [
      "Park on level ground and set the parking brake. Chock the rear wheels.",
      "Raise the front of the car and support it on axle stands.",
      "Hold the top and bottom of each front wheel and rock it. Feel for play. Turn the wheel by hand and listen for rough or rumbling noise.",
      "Check the hub nut for looseness, damage or a missing locking pin. Check the dust cap for damage.",
      "If the wheel bearing is rough or has play, replace the bearing. Do not just tighten a worn bearing.",
      "If you renew the hub nut, clean the thread and fit the new nut. With the wheel fitted and the car on the ground, torque the hub nut to 200 Nm (147.5 lb-ft).",
      "Some models need a new hub nut each time it is removed. Check the manual for your model year before you start.",
      "Lower the car. Re-check the wheel bolts to 120 Nm (88.5 lb-ft) and road test the car.",
    ],
  ),
  guide(
    "volkswagen-polo-gti-2-0-tsi-engine-oil-filter",
    "Volkswagen", "Polo", "2.0 TSI (GTI)", "Engine & Timing",
    "Engine oil and filter change (2.0 TSI GTI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new filter that matches the filter maker's listing for your engine code. Tighten it as the filter maker says.",
      "Fill with the engine oil grade and quantity given in the owner's manual for your engine code.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
    ],
    SOURCE_OIL_DRAIN_TSI,
  ),
  guide(
    "volkswagen-polo-1-6-tdi-engine-oil-filter",
    "Volkswagen", "Polo", "1.6 TDI", "Engine & Timing",
    "Engine oil and filter change (1.6 TDI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new filter that matches the filter maker's listing for your engine code. Tighten it as the filter maker says.",
      "Fill with the engine oil grade and quantity given in the owner's manual for your engine code.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
    ],
    SOURCE_OIL_DRAIN_TDI,
  ),
  guide(
    "volkswagen-tiguan-2-0-tsi-engine-oil-filter",
    "Volkswagen", "Tiguan", "2.0 TSI", "Engine & Timing",
    "Engine oil and filter change (2.0 TSI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new filter that matches the filter maker's listing for your engine code. Tighten it as the filter maker says.",
      "Fill with engine oil that meets VW 508 00. The open schedule data lists 0W-20 for the 2018-2024 2.0 TSI. Use the oil amount in the owner's manual for your engine code.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
      "The open schedule data lists an oil change about every 10,000 miles or 12 months for the 2018-2024 2.0 TSI. Follow your service display and service book.",
      "The 2.0 TSI engine uses a timing chain. The schedule data lists no set chain replacement interval. Check the manual for your model year.",
    ],
    SOURCE_TIGUAN_OIL,
  ),
  guide(
    "volkswagen-tiguan-1-4-tsi-engine-oil-filter",
    "Volkswagen", "Tiguan", "1.4 TSI", "Engine & Timing",
    "Engine oil and filter change (1.4 TSI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new filter that matches the filter maker's listing for your engine code. Tighten it as the filter maker says.",
      "Fill with the engine oil grade and quantity given in the owner's manual for your engine code.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
    ],
    SOURCE_OIL_DRAIN_TSI,
  ),
  guide(
    "volkswagen-tiguan-2-0-tdi-engine-oil-filter",
    "Volkswagen", "Tiguan", "2.0 TDI", "Engine & Timing",
    "Engine oil and filter change (2.0 TDI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new filter that matches the filter maker's listing for your engine code. Tighten it as the filter maker says.",
      "Fill with the engine oil grade and quantity given in the owner's manual for your engine code.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
    ],
    SOURCE_OIL_DRAIN_TDI,
  ),
  guide(
    "volkswagen-tiguan-1-4-tsi-spark-plugs",
    "Volkswagen", "Tiguan", "1.4 TSI", "Engine & Timing",
    "Spark plugs: replacement (1.4 TSI)",
    ["Spark plug socket", "Ratchet and extension", "Torque wrench", "Compressed air or brush", "New spark plugs"],
    ["Spark plugs: 25 Nm (18.4 lb-ft)"],
    [
      "Let the engine cool fully. Remove the engine cover if it blocks the ignition coils.",
      "Disconnect the ignition coil plugs. Remove the ignition coils and keep them in cylinder order.",
      "Clean around each spark plug hole with compressed air or a brush so dirt does not fall into the cylinder.",
      "Remove the old spark plugs. Check the new plugs for the correct type and gap for your engine code.",
      "Fit the new spark plugs by hand to avoid cross-threading. Torque each spark plug to 25 Nm (18.4 lb-ft). Do not over-tighten.",
      "Refit the ignition coils and connect their plugs. Refit the engine cover.",
      "Run the engine and check for a smooth idle. Scan for fault codes if a warning light stays on.",
      "Check the service schedule for your engine code. The source data lists this torque for VW 1.4 TSI and 1.8 TSI engines.",
    ],
    SOURCE_SPARK_PLUGS,
  ),
  guide(
    "volkswagen-tiguan-2-0-tsi-service-schedule",
    "Volkswagen", "Tiguan", "2.0 TSI", "Service & Filters",
    "Service schedule guide (2.0 TSI, 2018-2024)",
    [],
    [],
    [
      "Engine oil: change about every 10,000 miles or 12 months with VW 508 00 oil. The schedule data lists 0W-20. Many owners change oil sooner on the turbo engine.",
      "Engine air filter: inspect and renew about every 30,000 to 40,000 miles.",
      "Cabin air filter: renew about every 20,000 miles or each year.",
      "Brake fluid: change about every 3 years first, then every 2 years.",
      "Spark plugs: renew about every 40,000 miles. This interval is short for a turbo engine.",
      "Transmission: the 8-speed automatic lists a fluid service about every 80,000 miles.",
      "Coolant: VW G13 long-life coolant. Check the level. The schedule data lists no early flush.",
      "Timing: the 2.0 TSI engine uses a timing chain. The schedule data lists no set replacement interval.",
      "Direct injection can build carbon on the intake valves over high mileage. Check for rough running or fault codes if the car runs poorly.",
      "This is a general schedule from open data. Follow the service book and service display for your exact car.",
    ],
    SOURCE_TIGUAN_SCHEDULE,
  ),
  guide(
    "volkswagen-touran-1-4-2-0-tsi-engine-oil-filter",
    "Volkswagen", "Touran", "1.4 TSI / 1.8 TSI / 2.0 TSI", "Engine & Timing",
    "Engine oil and filter change (1.4 / 1.8 / 2.0 TSI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new filter that matches the filter maker's listing for your engine code. Tighten it as the filter maker says.",
      "Fill with the engine oil grade and quantity given in the owner's manual for your engine code.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
    ],
    SOURCE_OIL_DRAIN_TSI,
  ),
  guide(
    "volkswagen-touran-1-6-2-0-tdi-engine-oil-filter",
    "Volkswagen", "Touran", "1.6 TDI / 2.0 TDI", "Engine & Timing",
    "Engine oil and filter change (1.6 / 2.0 TDI)",
    OIL_TOOLS,
    ["Oil drain plug: 30 Nm (22.1 lb-ft)"],
    [
      "Park on level ground. Run the engine for 2 minutes, then switch it off and let it cool enough to touch.",
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer. Refit the drain plug and tighten it to 30 Nm (22.1 lb-ft).",
      "Remove the old oil filter. Fit a new filter that matches the filter maker's listing for your engine code. Tighten it as the filter maker says.",
      "Fill with the engine oil grade and quantity given in the owner's manual for your engine code.",
      "Run the engine for 1 minute. Stop it and wait 5 minutes. Check the oil level and add oil if needed.",
      "Check for leaks at the drain plug and filter. Lower the car and check the level again after the next drive.",
    ],
    SOURCE_OIL_DRAIN_TDI,
  ),
  guide(
    "volkswagen-touran-1-4-1-8-tsi-spark-plugs",
    "Volkswagen", "Touran", "1.4 TSI / 1.8 TSI", "Engine & Timing",
    "Spark plugs: replacement (1.4 / 1.8 TSI)",
    ["Spark plug socket", "Ratchet and extension", "Torque wrench", "Compressed air or brush", "New spark plugs"],
    ["Spark plugs: 25 Nm (18.4 lb-ft)"],
    [
      "Let the engine cool fully. Remove the engine cover if it blocks the ignition coils.",
      "Disconnect the ignition coil plugs. Remove the ignition coils and keep them in cylinder order.",
      "Clean around each spark plug hole with compressed air or a brush so dirt does not fall into the cylinder.",
      "Remove the old spark plugs. Check the new plugs for the correct type and gap for your engine code.",
      "Fit the new spark plugs by hand to avoid cross-threading. Torque each spark plug to 25 Nm (18.4 lb-ft). Do not over-tighten.",
      "Refit the ignition coils and connect their plugs. Refit the engine cover.",
      "Run the engine and check for a smooth idle. Scan for fault codes if a warning light stays on.",
      "Check the service schedule for your engine code. The source data lists this torque for VW 1.4 TSI and 1.8 TSI engines.",
    ],
    SOURCE_SPARK_PLUGS,
  ),
];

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
