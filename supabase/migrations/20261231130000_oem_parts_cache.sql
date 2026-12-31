-- Cache for online OEM part-number lookups (Catcar.info aftermarket catalogue).
-- One row per vehicle/engine lookup. Writes happen only through the oem-lookup
-- edge function with the service role key; the site reads results through it.

create table if not exists public.oem_part_cache (
  cache_key text primary key,                 -- make|model|year|engine (normalised)
  payload jsonb not null default '{}'::jsonb, -- {ok, available, rows, match, source, checked}
  created_at timestamptz not null default now()
);

alter table public.oem_part_cache enable row level security;

grant all privileges on public.oem_part_cache to service_role;

notify pgrst, 'reload schema';
