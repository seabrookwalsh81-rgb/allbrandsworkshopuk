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
