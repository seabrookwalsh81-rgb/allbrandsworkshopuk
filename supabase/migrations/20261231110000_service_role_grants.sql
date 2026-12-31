-- Service role grants for tables created by the migrations above.
-- Tables created in the Supabase SQL editor do not always inherit the default
-- grants, so the import script and edge functions (service_role) need explicit
-- privileges. Public read stays limited to the anon/authenticated grants in the
-- earlier migrations.

grant usage on schema public to anon, authenticated, service_role;

-- Server-side role used by importer scripts and edge functions.
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Public read grants repeated here so a fresh database ends up complete.
do $$
declare
  t text;
begin
  foreach t in array array[
    'part_categories', 'vehicle_generations', 'obd_codes', 'service_schedules',
    'charm_guides', 'charm_vehicle_map', 'charm_fallbacks', 'vehicle_image_overrides'
  ] loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = t) then
      execute format('grant select on public.%I to anon, authenticated', t);
    end if;
  end loop;
end $$;

-- Signed-in admins may write year photo overrides (see 20261231100000_vehicle_images.sql).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'vehicle_image_overrides') then
    grant insert, update, delete on public.vehicle_image_overrides to authenticated;
  end if;
end $$;

-- Ask PostgREST to reload its schema cache so new tables are visible at once.
notify pgrst, 'reload schema';
