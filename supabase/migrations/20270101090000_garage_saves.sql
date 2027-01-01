-- Garage saves and public account login.
-- Apply in the Supabase SQL editor (project mgluitlhxwygauyseqeb) after
-- 20261231120500_fix_guide_models_2.sql.
-- Each signed-in user can read and change only their own saved vehicles.

create table if not exists public.garage_vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  make text not null,
  model text not null default '',
  year integer not null default 0,
  engine text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, make, model, year, engine)
);

create index if not exists garage_vehicles_user_idx on public.garage_vehicles (user_id, created_at desc);

alter table public.garage_vehicles enable row level security;

revoke all on public.garage_vehicles from anon;
grant select, insert, update, delete on public.garage_vehicles to authenticated;
grant all on public.garage_vehicles to service_role;

drop policy if exists "garage_vehicles owner all" on public.garage_vehicles;
create policy "garage_vehicles owner all"
  on public.garage_vehicles for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Public sign-up is now open on the site, so lock the existing admin write
-- policies to the one admin account that already exists in this project.
drop policy if exists "vehicle_image_overrides admin write" on public.vehicle_image_overrides;
create policy "vehicle_image_overrides admin write"
  on public.vehicle_image_overrides for all to authenticated
  using (auth.uid() = '194c831c-fcf4-46b0-af54-61f766687141'::uuid)
  with check (auth.uid() = '194c831c-fcf4-46b0-af54-61f766687141'::uuid);

drop policy if exists "vehicle_images auth insert" on storage.objects;
create policy "vehicle_images auth insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'vehicle-images' and auth.uid() = '194c831c-fcf4-46b0-af54-61f766687141'::uuid);

drop policy if exists "vehicle_images auth update" on storage.objects;
create policy "vehicle_images auth update"
  on storage.objects for update to authenticated
  using (bucket_id = 'vehicle-images' and auth.uid() = '194c831c-fcf4-46b0-af54-61f766687141'::uuid)
  with check (bucket_id = 'vehicle-images' and auth.uid() = '194c831c-fcf4-46b0-af54-61f766687141'::uuid);

drop policy if exists "vehicle_images auth delete" on storage.objects;
create policy "vehicle_images auth delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'vehicle-images' and auth.uid() = '194c831c-fcf4-46b0-af54-61f766687141'::uuid);
