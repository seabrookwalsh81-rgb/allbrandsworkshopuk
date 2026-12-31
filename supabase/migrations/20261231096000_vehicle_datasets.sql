-- External automotive datasets: parts tree, chassis generations, OBD-II fault codes and service schedules.
-- Linked to the existing vehicle data by make/model/year (make_norm, model_norm, year).
-- The existing public.repair_guides table (uploaded PDF guides) stays untouched.
-- Cached charm.li pages live in public.charm_guides (see 20261231090000_charm_repair_guides.sql).
--
-- Sources:
--   lifeofcapo/car-api              car-parts.json (1,530 parts), car-brands.json (generation years)
--   Wal33D/dtc-database             data/dtc_codes.db (generic + manufacturer-specific codes)
--   foerbsnavi/OBDex                data/generic/*.yaml (symptoms, causes, descriptions for generic codes)
--   daimik/Car-Log                  app/db.py SEED_TYPES (starter maintenance catalog)
--   api-evangelist/vehicle-databases ServiceItem / MaintenanceInterval schema (published on apis.io)

-- 1. Parts catalogue tree -----------------------------------------------------
-- kind = 'category' -> 'subcategory' -> 'part'; parent_id points at the parent node.
-- make_norm is NULL for the universal catalogue (browsable for any selected vehicle).
create table if not exists public.part_categories (
  id text primary key,
  parent_id text references public.part_categories(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('category', 'subcategory', 'part')),
  slug text,
  source text not null default 'lifeofcapo/car-api',
  sort_order integer not null default 0,
  make_norm text,
  created_at timestamptz not null default now()
);
create index if not exists part_categories_parent_idx on public.part_categories (parent_id);
create index if not exists part_categories_kind_idx on public.part_categories (kind);

-- 2. Chassis generations ------------------------------------------------------
-- Generation year ranges from car-api car-brands.json, matched to make/model keys.
create table if not exists public.vehicle_generations (
  id bigserial primary key,
  make text not null,
  model text not null,
  make_norm text not null,
  model_norm text not null,
  generation text not null,
  year_from integer,
  year_to integer,
  source text not null default 'lifeofcapo/car-api',
  updated_at timestamptz not null default now(),
  unique (make_norm, model_norm, generation)
);
create index if not exists vehicle_generations_model_idx on public.vehicle_generations (make_norm, model_norm);

-- 3. OBD-II fault codes -------------------------------------------------------
-- One row per (code, manufacturer). Generic codes use manufacturer 'Generic'
-- and brand_norm NULL. Manufacturer codes link to the existing makes through
-- brand_norm (e.g. 'Ford', 'BMW', 'Volkswagen'), lower-case alphanumeric only.
create table if not exists public.obd_codes (
  code text not null,
  manufacturer text not null default 'Generic',
  manufacturer_key text not null default 'GENERIC',
  brand_norm text,
  is_generic boolean not null default false,
  type text,
  category text,
  title text not null,
  description text,
  symptoms jsonb not null default '[]'::jsonb,
  causes jsonb not null default '[]'::jsonb,
  repair jsonb,
  flags jsonb,
  related_codes text[] not null default '{}',
  enriched boolean not null default false,
  sources jsonb not null default '[]'::jsonb,
  reviewed date,
  source text,
  updated_at timestamptz not null default now(),
  primary key (code, manufacturer)
);
create index if not exists obd_codes_brand_idx on public.obd_codes (brand_norm);
create index if not exists obd_codes_manufacturer_key_idx on public.obd_codes (manufacturer_key);
create index if not exists obd_codes_code_idx on public.obd_codes (code);

-- 4. Service schedules --------------------------------------------------------
-- Structured after the Vehicle Databases ServiceItem + MaintenanceInterval
-- schema (serviceId, name, category, description, fluidSpec, quantity,
-- laborHours, oilFilterPartNumber, intervalMiles, intervalMonths), with UK
-- mileage intervals converted from the Car-Log starter catalog (km -> miles).
-- make/model are NULL for the universal UK schedule that applies to every model.
-- If an older table named service_schedules exists without service_key, keep it
-- as service_schedules_legacy and create the structured table.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'service_schedules'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'service_schedules' and column_name = 'service_key'
  ) then
    alter table public.service_schedules rename to service_schedules_legacy;
  end if;
end $$;

create table if not exists public.service_schedules (
  id text primary key,
  service_key text not null,
  name text not null,
  category text not null,
  description text,
  interval_miles integer,
  interval_months integer,
  fluid_spec text,
  quantity text,
  labor_hours numeric(4, 1),
  oil_filter_part_number text,
  applies_fuel text not null default 'any',
  make text,
  model text,
  make_norm text,
  model_norm text,
  source text,
  note text,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists service_schedules_vehicle_idx on public.service_schedules (make_norm, model_norm);

-- Public read access (the site shows these datasets); writes happen only with
-- the service role key through the import script.
alter table public.part_categories enable row level security;
alter table public.vehicle_generations enable row level security;
alter table public.obd_codes enable row level security;
alter table public.service_schedules enable row level security;

do $$
begin
  begin
    create policy "part_categories_public_read" on public.part_categories for select using (true);
  exception when duplicate_object then null;
  end;
  begin
    create policy "vehicle_generations_public_read" on public.vehicle_generations for select using (true);
  exception when duplicate_object then null;
  end;
  begin
    create policy "obd_codes_public_read" on public.obd_codes for select using (true);
  exception when duplicate_object then null;
  end;
  begin
    create policy "service_schedules_public_read" on public.service_schedules for select using (true);
  exception when duplicate_object then null;
  end;
end $$;

grant select on public.part_categories to anon, authenticated;
grant select on public.vehicle_generations to anon, authenticated;
grant select on public.obd_codes to anon, authenticated;
grant select on public.service_schedules to anon, authenticated;
