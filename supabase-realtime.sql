-- Suivi des commandes en direct (déjà appliqué sur le projet « Console depot »)
-- Le changement de statut dans l'admin arrive tout de suite dans l'espace client.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'site_content') then
    alter publication supabase_realtime add table public.site_content;
  end if;
end $$;
alter table public.orders replica identity full;
