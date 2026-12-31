-- Vehicle selector images: admin overrides table + public Storage bucket.
-- Apply in the Supabase SQL editor (project mgluitlhxwygauyseqeb) after
-- 20261231096000_vehicle_datasets.sql.

create table if not exists public.vehicle_image_overrides (
  image_key text primary key,          -- e.g. 'audi|a1|2019' (alphanumeric make|model|year)
  storage_path text not null,          -- object path inside the vehicle-images bucket
  action text not null default 'replace' check (action in ('flip', 'replace')),
  credit text,
  updated_at timestamptz not null default now()
);

alter table public.vehicle_image_overrides enable row level security;

grant select on public.vehicle_image_overrides to anon, authenticated;
grant insert, update, delete on public.vehicle_image_overrides to authenticated;

drop policy if exists "vehicle_image_overrides public read" on public.vehicle_image_overrides;
create policy "vehicle_image_overrides public read"
  on public.vehicle_image_overrides for select
  using (true);

drop policy if exists "vehicle_image_overrides admin write" on public.vehicle_image_overrides;
create policy "vehicle_image_overrides admin write"
  on public.vehicle_image_overrides for all to authenticated
  using (true) with check (true);

-- Public bucket for brand logos, model cutouts and year/generation photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehicle-images', 'vehicle-images', true, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do update set public = true;

drop policy if exists "vehicle_images public read" on storage.objects;
create policy "vehicle_images public read"
  on storage.objects for select
  using (bucket_id = 'vehicle-images');

drop policy if exists "vehicle_images auth insert" on storage.objects;
create policy "vehicle_images auth insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'vehicle-images');

drop policy if exists "vehicle_images auth update" on storage.objects;
create policy "vehicle_images auth update"
  on storage.objects for update to authenticated
  using (bucket_id = 'vehicle-images') with check (bucket_id = 'vehicle-images');

drop policy if exists "vehicle_images auth delete" on storage.objects;
create policy "vehicle_images auth delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'vehicle-images');
