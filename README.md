# allbrandsworkshopuk
# All Brands Workshop UK — Manual Library

Static web app for browsing and managing workshop manuals, backed by Supabase and deployed via Cloudflare Workers (Static Assets).

- **Live site:** https://allbrandsworkshopuk.elegant-drip.workers.dev
- **Admin panel:** https://allbrandsworkshopuk.elegant-drip.workers.dev/admin.html
- **Files:** `index.html`, `admin.html`, `wrangler.jsonc`

Edits committed to `main` automatically redeploy through Cloudflare.

## JDM theme and background

The site uses a Japanese JDM car theme: crimson red accents (`--jdm-red`, `--jdm-red-hot` etc. in the `JDM theme` CSS block at the end of the `<style>` in `index.html`), ink-black glass panels and a fixed night-scene background. The backgrounds are photographic-style night scenes made for this site. Desktop (`assets/jdm-bg.webp`, 1392x752) shows two white JDM coupes drifting in tyre smoke on a Japanese mountain pass at midnight, with a red full moon, Tokyo Tower and the city skyline. Mobile (`assets/jdm-bg-mobile.webp`, 752x1392, used when the screen is 48rem wide or less) shows a supplied picture of an orange Supra drifting on a rainy neon Tokyo street, fitted over a soft blurred copy of the same picture. The `body::before` layer shows the scene and the `body::after` layer adds a light dark veil so text stays easy to read. The yellow UK number plate, the green/red status colours and the print stylesheet are unchanged by the theme. To swap the scene, replace those two files (same names) or change the URLs in the `body::before` rules. The header roundel, favicon and theme-color use the same red sun colours.

## charm.li repair guides and wiring diagrams

Each guide page has a **Service Manual & Wiring Diagrams** section. It calls the Supabase edge function `charm-guide`, which:

- maps the guide's make, model and year to a charm.li manual (fuzzy matching for UK trims and US names, cache in `charm_vehicle_map`)
- caches the parsed page HTML, section titles and image list in `charm_guides`, linked to the vehicle by make, model and year
- copies diagram images into the public `diagrams` Storage bucket under `charm/`, rewrites `<img src>` to those files, and rate-limits all charm.li requests
- when charm.li has no manual (charm.li covers 1982-2013 only and is US-market biased), returns torque specs, oil capacities and consumable part numbers from the free AutoTools public API, cached in `charm_fallbacks`

Files:

- `supabase/migrations/20261231090000_charm_repair_guides.sql` - tables `charm_guides`, `charm_vehicle_map`, `charm_fallbacks` and public read policies
- `supabase/functions/charm-guide/index.ts` and `charm.ts` - the `charm-guide` edge function
- `scripts/seed-charm-guides.mjs` and `.github/workflows/seed-charm-guides.yml` - background seeder for Ford Focus, Ford Fiesta, VW Golf, BMW 3 Series, Honda Civic and Toyota Yaris (2000-2013)

One-time setup:

1. Apply the migration in the Supabase SQL editor (project `mgluitlhxwygauyseqeb`): paste `supabase/migrations/20261231090000_charm_repair_guides.sql` and run it (or run `supabase db push`).
2. Deploy the function: `supabase functions deploy charm-guide --project-ref mgluitlhxwygauyseqeb --no-verify-jwt` (or paste the two files into the Supabase dashboard function editor, function name `charm-guide`). `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase automatically. The app sends the publishable key in `apikey`/`Authorization` headers, so `--no-verify-jwt` is not required.
3. Optional seeding: GitHub → Actions → **Seed Charm.li Repair Guides** → Run workflow. Or locally: `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-charm-guides.mjs` (set `SEED_DRY_RUN=1` to print the plan, `SEED_MAX_VEHICLES` to cap a run).

Optional function env vars: `CHARM_MIN_GAP_MS` (default 1200 ms between charm.li requests), `CHARM_IMAGE_GAP_MS` (250 ms), `CHARM_MAX_IMAGES` (24 per page), `CHARM_TIME_BUDGET_MS` (45000 ms for image downloads per request). Pages are cached on first fetch, and diagram images downloaded later keep their charm.li URL if the Storage upload fails.

## External vehicle datasets: parts, generations, fault codes and service schedules

The site now has a unified **Vehicle Detail** page (`#vehicle&make=Ford&model=Focus&engine=1.6&year=2008&tab=specs`) with four tabs:

1. **Specs & Service Schedule** - vehicle specs, chassis generations from car-api and a UK mileage service schedule (oil, filters, spark plugs, brake fluid, etc.).
2. **Parts Categories** - a standardised parts tree (Braking, Filtration, Engine, Suspension & Steering, ...) with search, built from the 1,530 rows in car-api `car-parts.json`.
3. **Repair Guides & Diagrams** - uploaded `repair_guides` for the vehicle plus the charm.li manual / wiring diagram cache with the AutoTools fallback. If the `charm-guide` function is not deployed yet, the page calls the public AutoTools API directly for oil capacities, torque specs and part numbers.
4. **Fault Codes** - manufacturer-specific codes for the selected make plus all generic OBD-II codes, searchable by code or symptom, with detailed descriptions, symptoms, likely causes and repair estimates from OBDex.

Open the page from the **Vehicle Detail** button on the vehicle spec card, the **Open full vehicle page** link on any guide, or by choosing an engine in the Brand / Year Tree.

OEM and aftermarket numbers are shown with context: a plain-English part name and a short line that says what the part is (for example "Brake disc - The round metal disc that the brake pads press on to stop the car."), the catalogue name when it differs, the OEM number labelled as yours or the other vehicle's, and an aftermarket list where each line gives the maker and that maker's own part number for the same part. The part-name rules live in `PART_INFO_RULES` in `index.html`.

When an engine and year are chosen, the Vehicle Detail page shows only data for that engine and model year: guides, oil and torque rows, catalogue part rows, OEM diagrams and extra cardata.wiki variants for other engines or years are hidden (diagram part rows with no engine or year in the data stay visible and say so). In the cross-reference cards and the "All OEM Part Numbers" table, a part row whose OEM number is also listed for another vehicle gets fitment details in the style `2014 Audi TT · Audi OEM 1K0615301AD / ... >> your Volkswagen OEM 1K0615301AA · confirmed fitment`. "Confirmed fitment" means the same OEM number (ignoring spaces and case) is listed for both vehicles in `data/oem-parts.json`; a row with a different part name for the same number is marked "shares an OEM number, check the part name".

### Data files shipped with the site (`data/`)

Built by `node scripts/build-external-data.mjs` from cloned copies of the source repos (`REPOS_DIR`, default `/tmp/repos`):

- `data/parts-catalog.json` - 1,521 unique parts in 16 categories / 62 groups (lifeofcapo/car-api `car-parts.json`, English tree built from the part slugs).
- `data/generations.json` - 250 makes, 4,373 models, 8,273 generation ranges (lifeofcapo/car-api `car-brands.json`, merged with gor3a/vehicle-makes-models, ODbL).
- `data/service-schedules.json` - 16 UK service items in miles/months (daimik/Car-Log starter catalog, km converted to miles, plus the Vehicle Databases `ServiceItem` / `MaintenanceInterval` structure).
- `data/obd/manufacturers.json` - 9,314 manufacturer-specific codes in 32 groups (Wal33D/dtc-database).
- `data/obd/generic-index.json` + `data/obd/generic/<prefix>.json` - 9,625 generic codes (9,533 enriched with OBDex descriptions, symptoms, causes, repair data and flags; details lazy-loaded by 3-character code prefix).
- `data/obd/common.json` - 63 common generic codes shown by default.
- `vehicles.js` - 170 makes, 3,007 models, 37,399 engine rows. Dimensions (length, width, height, wheelbase) and body types were added from gor3a/vehicle-makes-models (ODbL) for 30,366 engine rows; missing top speed, 0-100, fuel economy and kerb weight values were also filled where the source had them.
- `data/vehicle-datasets-manifest.json` - counts and source list.

The build script needs `npm install` once (the only dependency is `yaml` for the OBDex files).

### Parts data: OEM diagrams, filters and cross-references

- `data/oem-diagrams.json` - 11,535 OEM parts diagrams for 51 makes with part numbers (split near half of the JSON bytes into `data/oem-diagrams-1.json` and `data/oem-diagrams-2.json` for the site by `node scripts/split-oem-diagrams.mjs`; each shard stays below the 25 MiB asset limit). Most come from Catcar.info. `python3 scripts/fetch-catcar-more.py` adds the Chrysler US/Mopar catalogue (Jeep, Dodge, Ram, Chrysler, Fiat 2017 model year) and the SsangYong catalogue. `python3 scripts/fetch-catcar-moto.py` adds motorcycles, boats, jet skis and outboard motors (837 diagrams, 18 makes, 20,764 OEM part rows: Honda Motorcycles, Kawasaki, Suzuki Motorcycles, Yamaha, Sea-Doo, Yamaha Marine, Evinrude, Johnson, Mercury Marine, Mariner, Force, MerCruiser, Suzuki Marine, Tohatsu, BRP Can-Am, Husaberg, Victory Motorcycles, Kymco). `python3 scripts/fetch-catcar-infiniti-jaguar-rr.py` adds Infiniti (from the Nissan catalogue), Jaguar and Rolls-Royce (from the BMW catalogue) diagrams (625 diagrams: 408 Infiniti, 168 Jaguar, 49 Rolls-Royce).
- `data/catcar-extra-parts.json` - 1,022 lorry/HGV aftermarket supplier part rows for 18 models of 7 makes (DAF, MAN, Scania, Iveco, Renault Trucks, Mercedes-Benz Trucks, Volvo Trucks), built by `python3 scripts/fetch-catcar-trucks.py` from the Catcar.info totalcatalog aftermarket listings. These are aftermarket supplier numbers, not manufacturer OEM numbers.
- `data/truck-oem-parts.json` - Mercedes-Benz lorry OEM part numbers with diagrams for Actros, Atego and Axor, built by `python3 scripts/fetch-catcar-truck-oem.py` from the Catcar.info Mercedes-Benz Truck-Europe catalogue. No free public OEM catalogue was found for the other lorry makes; their lorry data is aftermarket only.
- `data/aircraft-pma.json` - 4,344 aircraft OEM and FAA PMA part rows (3,777 merged into `oem-parts-extra`) for 610 models of 28 plane, helicopter and aircraft engine makes (Cessna, Piper, Beechcraft, Boeing, Airbus, Robinson Helicopter, Bell, Lycoming, Continental and others). Built by `scripts/fetch-aircraft-pma.py` from the FAA PMA open table `faa_pma` via OpenAirDocs (CC0 1.0). Each row gives the OEM part number an FAA-approved PMA replacement part is approved to replace.
- `data/oem-parts-extra/<make>.json` - OEM and aftermarket part rows in 121 make files, built by `node scripts/build-oem-parts-from-diagrams.mjs` from `data/oem-diagrams.json`, the HDASHER filter rows in `data/dasher-filter-parts.json`, `data/catcar-extra-parts.json`, `data/truck-oem-parts.json` and `data/aircraft-pma.json`. The site loads only the file for the selected make.
- `vehicles.js` and `data/generations.json` - 234 makes and 3,995 models in `vehicles.js`; 299 brands and 5,147 models in `data/generations.json`. `node scripts/add-missing-makes-to-vehicles.mjs` adds the 11 missing car makes (Changan, Dongfeng, Exeed, GAC, Great Wall, Haval, JAC, Jetour, Lynk & Co, Ora, Tank); `node scripts/add-noncar-makes-to-vehicles.mjs` adds motorcycle, marine, lorry and aircraft makes. These makes have parts catalogue entries only, no engine performance specs.
- `scripts/seed-more-repair-guides.mjs` - adds 217 repair guides to the Supabase `repair_guides` table from the open AutoTools torque/oil specs and Servlog maintenance schedules. `node scripts/seed-service-data-guides.mjs` adds 509 more original guides built from the oil, torque and coolant facts in `service-data.js` (408 engine oil capacity and grade guides, 53 torque sheets, 48 coolant type and capacity guides for 25 makes), fixes the brand spelling (Seat -> SEAT, Citroen -> Citroën, Mini -> MINI) and removes 108 placeholder rows (model names such as "GROUP 11A", "UnknownModel" or "AIM OF DEVELOPMENT"). The table holds 1,336 guides for 45 makes. `scripts/garage-models-upload.mjs` uploads the Garage 3D models to the public Supabase Storage bucket `vehicle-models`.
- `data/oem-crossrefs.json` - 1,215 OEM numbers with linked aftermarket part numbers (AutoPartsAPI/TecDoc, RockAuto, HDASHER filters).
- `data/dasher-filters.json` - HDASHER open filter OE and aftermarket cross-reference dataset (1,014 SKUs, 66 vehicle brands, 3,316 cross-references; CC BY 4.0, DOI 10.5281/zenodo.25655810, no key). Run `node scripts/fetch-dasher-filters.mjs` to refresh `data/dasher-filters.json`, `data/dasher-filter-parts.json` and the new entries in `data/oem-crossrefs.json`, then rebuild `oem-parts-extra`.
- `data/specs/` - cardata.wiki specifications per make (CC BY 4.0, 142 makes, 32,580 rows). Refresh with `node scripts/fetch-cardata-specs.mjs`, `node scripts/build-cardata-specs.mjs` then `node scripts/clean-cardata-specs.mjs` (free CSV per make, no key).

### Supabase tables and import

Apply `supabase/migrations/20261231096000_vehicle_datasets.sql` in the Supabase SQL editor (project `mgluitlhxwygauyseqeb`). It creates:

- `part_categories` (tree: category -> subcategory -> part, `parent_id` self-link, `make_norm` NULL = universal catalogue)
- `vehicle_generations` (make, model, make_norm, model_norm, generation, year_from, year_to)
- `obd_codes` (primary key `(code, manufacturer)`; generic rows use manufacturer `Generic`; manufacturer rows carry `brand_norm` to link to your makes; symptoms/causes/repair/flags/sources as jsonb)
- `service_schedules` (structured after the Vehicle Databases ServiceItem + MaintenanceInterval schema, `interval_miles`, `interval_months`, UK intervals; `make`/`model` NULL = all models). If an old table named `service_schedules` exists without a `service_key` column, the migration keeps it as `service_schedules_legacy` and creates the new table.

All four tables have RLS enabled with public read access (same as `charm_guides`).

To fill the tables, run the GitHub Action **Import External Vehicle Datasets** (uses the existing `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` secrets), or locally:

```
SUPABASE_URL=https://mgluitlhxwygauyseqeb.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-vehicle-datasets.mjs
```

Set `IMPORT_ONLY=parts,generations,schedules,obd` to import some tables, or `DRY_RUN=1` to validate row counts without writing.

### Sources

- lifeofcapo/car-api (MIT) - `car-parts.json`, `car-brands.json`
- gor3a/vehicle-makes-models (ODbL) - additional makes, models, generations and engine specs
- Wal33D/dtc-database - `data/dtc_codes.db`
- foerbsnavi/OBDex (data CC0) - `data/generic/*.yaml`
- daimik/Car-Log - `app/db.py` starter maintenance catalog
- api-evangelist/vehicle-databases - ServiceItem / MaintenanceInterval schema published on apis.io (the GitHub repo only links to it)

No app UI code from these repositories is copied; only the data and schema are extracted. The cached charm.li pages still use `charm_guides` (see the section above) so the live `repair_guides` table with your uploaded PDF guides is not changed.

### Extra specs and diagrams (2027-01-01)

- `data/specs/` - 32,580 extra engine and vehicle variants for 142 makes from the free cardata.wiki CSV exports (CC BY 4.0). Split by make and loaded only for the selected make. Shown in the Overview and Specs tabs (engine code, power, torque, 0-100, top speed, MPG, CO2, drive, weight, dimensions, tyres, brakes, battery).
- `data/oem-diagrams.json` - 11,535 OEM diagrams (source file; split for the live site into `data/oem-diagrams-1.json` and `data/oem-diagrams-2.json` by `scripts/split-oem-diagrams.mjs` to stay below the 25 MiB asset limit) with part numbers, categories and model year ranges (where known) across 51 makes, including Renault, Dacia, Peugeot, Citroen, Ford, Opel, Vauxhall, Volvo, Suzuki, Mazda, Honda and Subaru added from Catcar.info. Built by `scripts/fetch-catcar-diagrams.py`, `scripts/fetch-catcar-psa.py`, `scripts/fetch-catcar-ford.py`, `scripts/fetch-catcar-opel.py`, `scripts/fetch-catcar-volvo.py`, `scripts/fetch-catcar-suzuki.py`, `scripts/fetch-catcar-mazda.py`, `scripts/fetch-catcar-honda.py`, `scripts/fetch-catcar-subaru.py`, `scripts/fetch-catcar-kia.py`, `scripts/fetch-catcar-hyundai.py`, `scripts/fetch-catcar-vag.py`, `scripts/fetch-catcar-mini.py`, `scripts/fetch-catcar-lexus.py`, `scripts/fetch-catcar-infiniti-jaguar-rr.py` and earlier Catcar fetches. Categories and year ranges can be rebuilt with `scripts/fix-diagram-categories.py`. The Repair and Parts tabs filter diagrams to the selected model year when a year range is known.
- `data/coverage-report.md` - counts for every make: models, engines, extra specs, diagrams, OEM part numbers and missing fields.
- `data/oem-parts-extra/` - 151,599 extra OEM and aftermarket part rows in 121 make files, built from the OEM diagram part lists, the HDASHER filter rows, Catcar lorry and Mercedes-Benz truck rows and FAA aircraft PMA rows by `scripts/build-oem-parts-from-diagrams.mjs`. Split by make and loaded only for the selected make in the Parts tab.
- `vehicles.js` - missing top speed, 0-100, fuel use, weight, dimensions, torque, engine size, fuel, gearbox, drive and year-end values filled from the cardata specs by `scripts/fill-vehicles-from-cardata.mjs`, and 5,918 missing engine rows added (existing values are not overwritten).
- `scripts/fetch-cardata-specs.mjs` downloads the cardata CSVs; `scripts/build-cardata-specs.mjs` splits them into `data/specs/`.

### Data clean-up (2027-01-01)

- `scripts/clean-cardata-specs.mjs` - merges cardata files that use another make name into the main make file (for example DS AUTOMOBILES into DS, RAM Trucks into Ram, TATA MOTORS into Tata, Chrysler Jeep into Jeep), decodes HTML entities and broken characters, and removes impossible values (top speed above 460 km/h, weight outside 100-4,000 kg, size outside the normal car range, fuel use above 40 L/100 km, and so on). It also rebuilds `data/specs/index.json`.
- `scripts/fix-vehicles-data.mjs` - fixes model names that include the make company name (for example "AUTOMOBILES DS 3" becomes "DS 3", "Trucks 1500" becomes "1500", "MERCEDES BENZ GLC Class" becomes "GLC Class"), decodes HTML entities, removes junk rows named "nan", and sets impossible spec values to empty.
- `scripts/add-cardata-makes-to-vehicles.mjs` - adds makes that were in `data/specs/` but not in `vehicles.js` (Abarth, BAC, Farizon, GWM, Ginetta, LEVC, Leapmotor, Munro, Skywell and Zender).
- The model matcher in `index.html` now also compares spec model names without a generation code in brackets and without the make name, so models with short names (X3, A5, 75 and others) find their extra specs.

## Three-step vehicle selector and vehicle images

The header button **Select Vehicle** (or `#select`) opens a 7zap-style step-by-step selector in a light panel with white rounded cards and a breadcrumb at the top (`Brands > Audi > A1 > 2019`).

1. **Step 1 - Brands**: responsive card grid of all makes in the database (2 columns on mobile, 4-6 on desktop). The transparent manufacturer logo from `filippofilip95/car-logos-dataset` (`logos/optimized/*.png`) sits on top, with the bold brand name below. Makes missing from that dataset use a neutral generic badge. Brands sold, or once sold, in the UK come first in alphabetical order; makes not seen in the UK go to the bottom. The same UK-first order is used by the home brand grid, the Browse makes list and the make menu (`UK_BRAND_NAMES` and `ukMakeCompare` in `index.html`).
2. **Step 2 - Models**: tap a brand to see every model for it, each with a background-removed, left-facing car cutout and the model name below.
3. **Step 3 - Years**: tap a model to see every available model year from `generations.json` (with the model years in `vehicles.js` as a fallback), each with the year in bold and the generation name below. Tap a year to open the Vehicle Detail page with breadcrumb, **Engine / Trim** selector, a year photo card, and the four tabs (Specs & Service Schedule, Parts Categories, Repair Guides & Diagrams, Fault Codes).

Vauxhall uses the Opel generation records and photos, because car-api stores the Corsa, Astra, Mokka and Insignia under Opel.

### Image pipeline (`scripts/fetch-vehicle-images.mjs`)

- **Brand logos**: downloads the optimized PNGs for every make and normalises them to 400x250 transparent PNG in `data/images/brands/`.
- **Car photos**: searches the Wikimedia Commons API for a Creative Commons photo per Brand + Model + generation/facelift, stores the credit and source link in `data/vehicle-images.json`. A photo is cached per generation, so consecutive years in the same body style share one file (`data/images/cars/<make>/<model>/<generation>-<from-year>.png`) and no extra API call is made. Facelift and new-generation years get a different photo (for example Audi A1 2010-2017 8X vs 2018+ GB; VW Golf Mk7 vs Mk7 Facelift; Tesla Model 3 2017-2019 vs 2020-2022 facelift vs 2023+ Highland).
- **Processing**: `@imgly/background-removal-node` removes the background, a silhouette check mirrors right-facing photos so every car faces left, and the canvas is normalised to a 400x250 transparent PNG. The admin can flip any single year by hand.
- **Fallback**: when no year photo is found, the frontend shows a left-facing generic car silhouette (`data/images/silhouette-car-left.svg`, also inlined in `index.html`).
- **Seed run and bulk run**: the committed data now covers 453 generation photos and 173 model cards across 33 makes; photos and credits live in `data/vehicle-images.json` and the public `vehicle-images` Storage bucket. Model cards are used whenever no generation photo exists for a year. Keep this list tidy: pick exterior front/side photos, never rear views. Run the workflow again with a new `models` list to fill more makes.
- **Sporty and modified photos (`scripts/fetch-modified-car-images.py`)**: 33 tuned or modified cars (mostly Japanese: Mazda RX-7, RX-8, MX-5 and 3 MPS; Honda Civic, Civic Type R, Prelude, CR-Z, Accord, Accord Euro, Jazz, S660 and S2000; Toyota Supra, GR Supra, MR2, GT 86, Celica, GR Yaris and GR Corolla; Nissan Skyline, Micra 350SR and 350Z; Subaru WRX STi, Legacy and Forester; Mitsubishi 3000 GT and Eclipse; Lexus IS, RC and GS; Acura RSX; Infiniti G35) come from Wikimedia Commons files under CC0, public domain, CC BY or CC BY-SA licences, listed with the exact file title in `scripts/modified-car-targets.json`. The script cuts out the background with rembg (u2net), keeps the largest object, turns the car to face left and saves the same 400x250 transparent card, then uploads it and writes the credit to `data/vehicle-images.json`. Pinterest photos are not used because they are copyrighted. Run it with the rembg virtualenv: `/tmp/pyenv/bin/python scripts/fetch-modified-car-images.py`.
- **Sporty photo sweep (`scripts/collect-sporty-car-images.py`)**: this script widens the sporty cards to many more models. The plan step (`--plan`) crawls the Wikimedia Commons tuning categories (`Category:Automobile tuning by brand`, the per-model `(tuning)` categories and `Category:Tuned automobiles`), matches each file title to a make and model in `vehicles.js`, checks licence, size and shape, and writes `scripts/sporty-car-targets.json` (698 photos for 333 models). The category step (`--plan-cats pairs.json --out sporty-car-model-targets.json`) fills sporty models that still had no photo from their own Commons model category and writes `scripts/sporty-car-model-targets.json` (240 photos for 83 models such as Volkswagen Golf R, Ford Focus ST, Alfa Romeo Giulia Quadrifoglio, BMW M1 and Porsche 911 GT3 RS). The fetch step (`--fetch --workers 3`) downloads each photo, cuts out the background with rembg, checks the cut-out shape, tries the next candidate when a cut-out fails, uploads the PNG to the `vehicle-images` bucket and writes the card and credit to `data/vehicle-images.json`. Cards that failed the visual check were removed (or set back to their older card). The site now has 403 sporty or tuned model cards (245 tuned photos and 158 sporty model photos) across 51 makes, saved as `data/images/cars/<make>/<model>/tuned-<year>.png` and `sport-<year>.png`.

The image script dependencies (`@imgly/background-removal-node`, `sharp`) live in `scripts/package.json`, not in the root `package.json`, so the Cloudflare static build stays light. Install them once with `npm ci --prefix scripts`. The GitHub workflow does this automatically.

Commands:

```
node scripts/fetch-vehicle-images.mjs --seed                 # priority UK models
node scripts/fetch-vehicle-images.mjs --logos-only           # brand logos only
node scripts/fetch-vehicle-images.mjs --models "Audi:A1,BMW:3 Series" --limit 20
node scripts/fetch-vehicle-images.mjs --makes "Audi,BMW" --workers 2
node scripts/fetch-vehicle-images.mjs --skip-logos --models "Tesla:Model 3" --force
node scripts/fetch-vehicle-images.mjs --skip-logos --retry-missing    # retry missing photos, refresh pinned overrides
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/fetch-vehicle-images.mjs --upload-only
python3 scripts/collect-sporty-car-images.py --plan                  # crawl + match Commons tuning categories
python3 scripts/collect-sporty-car-images.py --plan-cats pairs.json --out sporty-car-model-targets.json
/tmp/pyenv/bin/python scripts/collect-sporty-car-images.py --fetch --targets scripts/sporty-car-targets.json --workers 3
```

Set `UPLOAD_TO_STORAGE=1` (or pass `--upload-only`) to create the public Storage bucket `vehicle-images` and upload every file in `data/images/`. The script then writes `storage.publicBase` into `data/vehicle-images.json`; the frontend loads the bucket URL first and falls back to the bundled `data/images/` copy. API calls are cached in `IMAGE_CACHE_DIR` (default `/tmp/abb-vehicle-images-cache`) and throttled (`COMMONS_GAP_MS`, default 1500 ms) to respect Wikimedia rate limits. Missing-photo markers are skipped on later runs unless you pass `--force`.

### GitHub Action

`.github/workflows/fetch-vehicle-images.yml`:

- On push (paths `data/images/**`, `data/vehicle-images.json`, the script or the workflow): runs `--upload-only` with the `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` secrets, creates the `vehicle-images` bucket if needed and uploads the committed images.
- On manual run (**Fetch & Upload Vehicle Selector Images**): fetches photos (optional `models`, `makes`, `limit`, `force`), uploads them, and commits the new PNGs and manifest back to `main` with `[skip ci]`.

### Supabase deploy workflow (`deploy-supabase.yml`)

The GitHub Action **Apply Supabase migrations and deploy functions** runs on every push that touches `supabase/**` or `scripts/apply-supabase-migrations.mjs` (and on manual dispatch). It needs the repository secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_ID`. It runs every file in `supabase/migrations/` in name order through the Supabase Management API, then deploys the `vrm-resolve` and `charm-guide` edge functions. If the repository secret `DVLA_API_KEY` exists, it also sets that function secret. No local Supabase CLI or service key is needed.

### Car image API (carimage.dev) - optional
Models with no local photo show the neutral silhouette. You can fill them with hosted photos from [carimage.dev](https://carimage.dev): 9 views, transparent background, and a right-hand-drive image for the UK market (`--market GB`). The site shows the hosted URL on selector cards and the vehicle detail hero when no local photo exists. The image loads from the carimage.dev CDN, so no key is in the page.

1. Create an account at https://carimage.dev/dashboard and make an API key (`cimg_...`).
2. Save it as the project secret `CARIMAGE_API_KEY` (Freebuff: Settings -> Project settings -> Secrets).
3. List the next models without a photo (no key needed), then fill some:

```bash
node scripts/carimage-dev-urls.mjs --list --limit 30
CARIMAGE_API_KEY=... node scripts/carimage-dev-urls.mjs --limit 30
node scripts/carimage-dev-urls.mjs --pairs "Volkswagen:Golf R,BMW:M3" --limit 2
```

The script resolves each make and model for free, asks for hosted URLs (`POST /api/v1/hosted-urls`, market `GB` by default, view `front-3-4`, colour `silver`, 640x400 WebP/PNG), and writes `data/carimage-models.json`. Commit that file and push. An image counts once per month when it first loads on the site. Plans: Free 30 vehicle images (+30 one-time), Starter $59/month 100, Pro $99/month 2,500, Business $199/month 10,000. API docs: https://carimage.dev/agents.md

### Registration lookup (DVLA)

The **Look up VRM** card on the home page calls the Supabase edge function `vrm-resolve`. The page always does a real DVLA lookup. Add `DVLA_API_KEY` as a GitHub repository secret (Settings -> Secrets and variables -> Actions); the **Apply Supabase migrations and deploy functions** workflow pushes it to the Supabase function. You can also add it directly in Supabase (Edge Functions -> Secrets). Demo results are marked as demo and never answer a real lookup. The page explains DVLA errors: a 404 means DVLA has no record for that registration; a 403 means DVLA did not accept the saved key.

DVLA does not return the model name. The `vrm-resolve` function also calls the free anonymous IsItAGoodCar API (`https://api.isitagoodcar.com/api/v1/vehicles/{vrm}/`), which reads the model from the DVSA MOT record. No key is needed. Anonymous limits are 10 requests per minute and 50 per day per IP; if the call fails or is rate limited, the DVLA result still works. The model is cached in the same `vrm_vehicles.dvla_payload` row under `_third_party_model`. The page then matches the reported model (for example `TRANSPORTER`) to the site model names (for example `Transporter Kombi`) and narrows the engine list, guides, OEM parts and manual filter. Cars with no MOT record yet may have no model.

DVLA has no login portal for the Vehicle Enquiry Service key. DVLA sends the key by email after approving the application. DVLA can send two keys: a **test** key and a **live** key. The live service needs the live key. Copy the live key from the DVLA email and update the GitHub repository secret `DVLA_API_KEY` (Settings -> Secrets and variables -> Actions -> `DVLA_API_KEY` -> Update). Then run the **Apply Supabase migrations and deploy functions** workflow. If the saved key is the test key, the lookup page says so.

### Admin: Flip Image / Replace Photo

`admin.html` -> **3. Vehicle Selector Photos**: choose Brand, Model and Year. Click **Flip Image** to mirror that year's photo, or **Replace Photo** to upload a new one (a transparent PNG cut-out gives the best result). Both buttons need a signed-in admin (step 1). The page normalises the result to 400x250 PNG, uploads it to `vehicle-images/cars/<make>/<model>/year-<year>.png`, and upserts a `vehicle_image_overrides` row. The selector and the Vehicle Detail page read those rows and show the year-specific override with a cache-busting `?v=` value.

Apply the SQL first (Supabase SQL editor, project `mgluitlhxwygauyseqeb`):

- `supabase/migrations/20261231090000_charm_repair_guides.sql`
- `supabase/migrations/20261231096000_vehicle_datasets.sql`
- `supabase/migrations/20261231100000_vehicle_images.sql` - table `vehicle_image_overrides` (public read, authenticated write), public bucket `vehicle-images`, and Storage object policies.

Photo credits are shown in the selector's **Photo credits & sources** panel and under the vehicle photo card. Photos come from Wikimedia Commons under their individual Creative Commons licences; logos come from `filippofilip95/car-logos-dataset`.

## RockAuto OEM cross-reference updates (every 10 minutes)

`.github/workflows/rockauto-hourly.yml` runs every 10 minutes (and on manual dispatch). GitHub Actions can delay scheduled runs at busy times. Each run searches up to 6 new OEM numbers from `data/oem-parts.json` that have no cross-reference yet, reads up to 3 RockAuto product info pages per search, saves the visible OEM / Interchange Numbers, then runs `scripts/build-rockauto-crossrefs.mjs` to merge new links into `data/oem-crossrefs.json`. The workflow commits `data/rockauto/` and `data/oem-crossrefs.json` to `main`; Cloudflare then redeploys the site so the cross-reference section updates automatically.

- Scraper: `scripts/rockauto/scrape.mjs` (Playwright Chromium, own `package.json` in `scripts/rockauto/`). It uses a normal browser session because direct requests get a RockAuto security-code page. If RockAuto shows a security-code or CAPTCHA page, the run stops and saves only the pages read before the block. It does not try to bypass the check.
- State: `data/rockauto/search-results.json`, `data/rockauto/moreinfo-results.json`, `data/rockauto/moreinfo-queue.json` and `data/rockauto/status.json` (last run result and counts). Existing searched numbers are skipped, so each run continues with the next batch.
- Local test: `ROCK_DRY_RUN=1 node scripts/rockauto/scrape.mjs` lists the next candidates without opening a browser. Set `ROCK_SEARCH_LIMIT`, `ROCK_INFO_PER_SEARCH` or `ROCK_DELAY_MS` to change the batch size or pause. The workflow can also be started by hand from GitHub Actions → **RockAuto OEM cross-reference scrape (every 10 minutes)** → Run workflow.
- Notes: `data/rockauto/README.md`.

### Units and crash ratings

- Page units are UK: mph, 0-62 mph (from the 0-100 km/h test figure), mpg UK, miles, bhp, Nm, kg, mm and litres. cardata rows stay metric and the page converts them; garage repair steps, oil intervals and schedule notes are stored in UK units.
- Crash ratings come from Euro NCAP car assessments (2017 to 2026, in `data/euro-ncap.json`) with a live US NHTSA rating fallback for models sold in the US. `ncapModelKeys` handles "/" model names ("3 / Axela"), make prefixes ("DS 3") and known aliases. Vehicles with no public rating show a clear note with links. Aircraft, boat, motorcycle and lorry makes skip the car MOT and crash blocks.
