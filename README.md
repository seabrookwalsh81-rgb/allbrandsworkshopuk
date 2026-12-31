# allbrandsworkshopuk
# All Brands Workshop UK — Manual Library

Static web app for browsing and managing workshop manuals, backed by Supabase and deployed via Cloudflare Workers (Static Assets).

- **Live site:** https://allbrandsworkshopuk.elegant-drip.workers.dev
- **Admin panel:** https://allbrandsworkshopuk.elegant-drip.workers.dev/admin.html
- **Files:** `index.html`, `admin.html`, `wrangler.jsonc`

Edits committed to `main` automatically redeploy through Cloudflare.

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

### Data files shipped with the site (`data/`)

Built by `node scripts/build-external-data.mjs` from cloned copies of the source repos (`REPOS_DIR`, default `/tmp/repos`):

- `data/parts-catalog.json` - 1,521 unique parts in 16 categories / 62 groups (lifeofcapo/car-api `car-parts.json`, English tree built from the part slugs).
- `data/generations.json` - 137 makes, 2,291 models, 4,538 generation ranges (lifeofcapo/car-api `car-brands.json`).
- `data/service-schedules.json` - 16 UK service items in miles/months (daimik/Car-Log starter catalog, km converted to miles, plus the Vehicle Databases `ServiceItem` / `MaintenanceInterval` structure).
- `data/obd/manufacturers.json` - 9,314 manufacturer-specific codes in 32 groups (Wal33D/dtc-database).
- `data/obd/generic-index.json` + `data/obd/generic/<prefix>.json` - 9,625 generic codes (9,533 enriched with OBDex descriptions, symptoms, causes, repair data and flags; details lazy-loaded by 3-character code prefix).
- `data/obd/common.json` - 63 common generic codes shown by default.
- `data/vehicle-datasets-manifest.json` - counts and source list.

The build script needs `npm install` once (the only dependency is `yaml` for the OBDex files).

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
- Wal33D/dtc-database - `data/dtc_codes.db`
- foerbsnavi/OBDex (data CC0) - `data/generic/*.yaml`
- daimik/Car-Log - `app/db.py` starter maintenance catalog
- api-evangelist/vehicle-databases - ServiceItem / MaintenanceInterval schema published on apis.io (the GitHub repo only links to it)

No app UI code from these repositories is copied; only the data and schema are extracted. The cached charm.li pages still use `charm_guides` (see the section above) so the live `repair_guides` table with your uploaded PDF guides is not changed.
