-- CONSOL DÉPÔT — Retour arrière de la refonte côté base (étapes 2 à 7), à partir de la sauvegarde du 13/12/2026.
-- À exécuter dans Supabase → SQL Editor (rôle postgres), en une fois. Tout est dans une transaction : en cas d'erreur, rien
-- n'est modifié.
-- Rétablit : définitions et droits d'exécution des fonctions d'origine, politiques RLS (schémas public et storage), droits
-- des tables pour anon/authenticated, réglages des buckets ; arrête les tâches planifiées ; retire les déclencheurs ajoutés.
-- Conserve : nouvelles colonnes et tables (sans effet pour l'ancien site), commandes et paiements enregistrés depuis.
-- Les contenus (textes du site) et la date de fin du code CONSOL10 ne sont PAS remis à l'état d'origine par défaut (tes
-- modifications faites depuis seraient perdues) : voir la section 7, à décommenter si besoin.
-- Côté fonctions Edge : redéployer le code de « fonctions-avant-refonte/ » (create-checkout, stripe-webhook).
begin;

do $$ begin
  if to_regclass('backup_20261213.fonctions') is null then raise exception 'Sauvegarde backup_20261213 introuvable : retour arrière impossible'; end if;
end $$;

-- 1. Tâches planifiées de la refonte
do $$ begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobname) from cron.job where jobname in ('cd-email-worker', 'cd-maintenance');
  end if;
end $$;

-- 2. Déclencheurs ajoutés (anti-abus, garde des avis, e-mail d'expédition, alerte contact)
drop trigger if exists trg_rate_contact on public.contact_messages;
drop trigger if exists trg_rate_newsletter on public.newsletter_subscribers;
drop trigger if exists trg_rate_bot on public.bot_messages;
drop trigger if exists trg_review_guard on public.reviews;
drop trigger if exists trg_order_shipped on public.orders;
drop trigger if exists trg_contact_alert on public.contact_messages;

-- 3. Fonctions d'origine : définitions puis droits d'exécution (tels qu'enregistrés le 13/12/2026)
do $$
declare r record; e text; g text; sig text;
begin
  for r in select * from backup_20261213.fonctions loop
    execute r.definition;
    sig := format('public.%I(%s)', r.nom, r.arguments);
    execute format('revoke all on function %s from public, anon, authenticated', sig);
    if r.droits is null then
      execute format('grant execute on function %s to public', sig);   -- droits par défaut de PostgreSQL
    else
      foreach e in array r.droits::text[] loop
        g := split_part(e, '=', 1);
        if split_part(split_part(e, '=', 2), '/', 1) like '%X%' then
          if g = '' then execute format('grant execute on function %s to public', sig);
          elsif g in ('anon', 'authenticated', 'service_role') then execute format('grant execute on function %s to %I', sig, g);
          end if;
        end if;
      end loop;
    end if;
  end loop;
end $$;

-- 4. Politiques RLS : chaque table présente dans la sauvegarde retrouve exactement ses politiques d'origine
do $$
declare t record; p record; roles text;
begin
  for t in select distinct schemaname, tablename from backup_20261213.politiques loop
    for p in select policyname from pg_policies where schemaname = t.schemaname and tablename = t.tablename loop
      execute format('drop policy %I on %I.%I', p.policyname, t.schemaname, t.tablename);
    end loop;
  end loop;
  -- politiques créées par la refonte sur ces mêmes tables (ex. storage_admin_list) : supprimées ci-dessus
  for p in select * from backup_20261213.politiques loop
    select string_agg(case when x = 'public' then 'public' else quote_ident(x) end, ', ') into roles from unnest(p.roles::text[]) x;
    execute format('create policy %I on %I.%I as %s for %s to %s%s%s', p.policyname, p.schemaname, p.tablename,
                   p.permissive, p.cmd, roles,
                   case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
                   case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end);
  end loop;
end $$;

-- 5. Droits des tables pour anon / authenticated (rétablis à l'identique)
do $$
declare r record;
begin
  for r in select * from backup_20261213.droits_tables loop
    if to_regclass('public.' || quote_ident(r.table_name)) is not null then
      execute format('grant %s on public.%I to %I', r.privilege_type, r.table_name, r.grantee);
    end if;
  end loop;
end $$;

-- 6. Réglages des buckets de fichiers
update storage.buckets b set public = s.public, file_size_limit = s.file_size_limit, allowed_mime_types = s.allowed_mime_types
  from backup_20261213.buckets s where s.id = b.id;

-- 7. FACULTATIF — contenus et code promo d'origine (décommenter pour revenir aux textes du 13/12/2026)
-- update public.site_content c set value = s.value from backup_20261213.site_content s where s.key = c.key and c.key = 'content';
-- update public.promotions p set ends_at = s.ends_at from backup_20261213.promotions s where s.id = p.id;

commit;
