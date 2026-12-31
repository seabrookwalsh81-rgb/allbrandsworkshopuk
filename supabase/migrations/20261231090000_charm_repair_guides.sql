-- Charm.li repair guide + wiring diagram cache.
-- Keeps the existing public.repair_guides table (uploaded PDF guides) untouched.
-- These tables hold pages downloaded from charm.li (Operation CHARM), with images
-- copied into the public "diagrams" Storage bucket, and AutoTools fallback data
-- for vehicles charm.li does not cover (charm.li covers 1982-2013 only).

-- 1. Cached charm.li pages -------------------------------------------------
create table if not exists public.charm_guides (
  id uuid primary key default gen_random_uuid(),
  make text not null,
  model text not null,
  year integer not null,
  path text not null default '',            -- sub-page path relative to the charm.li model root ('' = root page)
  path_key text not null default '',        -- normalised path for lookups
  make_norm text not null,
  model_norm text not null,
  vehicle_key text not null,                -- make_norm|model_norm|year - links to public.vehicles by make/model/year
  charm_make text,                          -- charm.li make directory label, e.g. "Mercedes Benz"
  charm_year integer,
  charm_model_path text,                    -- charm.li path, e.g. "Ford/2010/Focus%20L4-2.0L"
  charm_model_label text,                   -- e.g. "Focus L4-2.0L"
  title text,
  html text,                                -- sanitised HTML with cached image URLs rewritten
  sections jsonb not null default '[]'::jsonb, -- [{title, path, kind}]
  images jsonb not null default '[]'::jsonb,   -- [{original, stored, url, contentType, bytes}]
  source_url text,
  fetched_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint charm_guides_page_key unique (make_norm, model_norm, year, path_key)
);

create index if not exists charm_guides_vehicle_idx on public.charm_guides (make_norm, model_norm, year);
create index if not exists charm_guides_vehicle_key_idx on public.charm_guides (vehicle_key);

-- 2. Fuzzy-match cache: vehicle make/model/year -> charm.li directory ---------
create table if not exists public.charm_vehicle_map (
  make_norm text not null,
  model_norm text not null,
  year integer not null,
  charm_make text not null,
  charm_make_href text not null,
  charm_model_path text not null,
  charm_model_label text not null,
  score integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (make_norm, model_norm, year)
);

-- 3. AutoTools fallback cache (charm.li not available for this vehicle) ------
create table if not exists public.charm_fallbacks (
  key text primary key,                     -- make_norm|model_norm|year
  make text not null,
  model text not null,
  year integer not null,
  reason text,
  payload jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now()
);

-- Row level security: public read (the site shows cached guides and fallbacks),
-- writes happen only through the edge function with the service role key.
alter table public.charm_guides enable row level security;
alter table public.charm_vehicle_map enable row level security;
alter table public.charm_fallbacks enable row level security;

do $$
begin
  begin
    create policy "charm_guides_public_read" on public.charm_guides
      for select using (true);
  exception when duplicate_object then null;
  end;
  begin
    create policy "charm_vehicle_map_public_read" on public.charm_vehicle_map
      for select using (true);
  exception when duplicate_object then null;
  end;
  begin
    create policy "charm_fallbacks_public_read" on public.charm_fallbacks
      for select using (true);
  exception when duplicate_object then null;
  end;
end $$;

grant select on public.charm_guides to anon, authenticated;
grant select on public.charm_vehicle_map to anon, authenticated;
grant select on public.charm_fallbacks to anon, authenticated;
