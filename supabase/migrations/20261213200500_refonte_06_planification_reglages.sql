-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 6 : tâches planifiées et réglages publics.

-- Déclenche le worker d'e-mails uniquement s'il y a quelque chose à envoyer
create or replace function private.kick_email_worker() returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_tok text;
begin
  if not exists (select 1 from public.email_outbox where status = 'pending' and next_attempt_at <= now()) then return; end if;
  select value into v_url from private.settings where key = 'functions_url';
  v_tok := private.internal_token();
  if v_url is null or v_tok is null then return; end if;
  perform net.http_post(url := v_url || '/email-worker',
                        body := jsonb_build_object('source', 'cron'),
                        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cd-internal', v_tok),
                        timeout_milliseconds := 25000);
end $$;
revoke all on function private.kick_email_worker() from public, anon, authenticated;

-- Maintenance horaire : purge anti-abus, commandes jamais payées annulées après 48 h (sans e-mail), code promo libéré
create or replace function private.maintenance() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  delete from private.rate_hits where at < now() - interval '1 day';
  for r in select id from public.orders
            where payment_status = 'pending' and status = 'confirmed' and created_at < now() - interval '48 hours'
  loop
    update public.orders set payment_status = 'failed', status = 'cancelled' where id = r.id;
    perform private.release_promo(r.id);
  end loop;
end $$;
revoke all on function private.maintenance() from public, anon, authenticated;

select cron.schedule('cd-email-worker', '* * * * *', $$select private.kick_email_worker()$$);
select cron.schedule('cd-maintenance', '17 * * * *', $$select private.maintenance()$$);

-- Réglages publics (lus par le site et par les fonctions Edge). Modifiables dans l'administration (onglet Réglages).
-- Les informations légales reprennent celles déjà publiées sur le site et restent « à vérifier » tant que le propriétaire
-- ne les a pas confirmées (voir docs/A-FOURNIR-PAR-LE-PROPRIETAIRE.md).
insert into public.site_content (key, value) values ('settings', jsonb_build_object(
  'version', 1,
  'site_url', 'https://consoledepot.fr/',
  'payment_methods', jsonb_build_array('card', 'klarna'),
  'company', jsonb_build_object(
    'name', 'CONSOL DÉPÔT',
    'legal_form', '',
    'capital', '150 000 €',
    'siret', '184 328 498 00029',
    'vat', '',
    'address', '8 rue de Paris, 75009 Paris, France',
    'email', 'contact@depotconsole.com',
    'email_admin', '',
    'phone', '',
    'mediator', '',
    'host', '',
    'verified', false),
  'studio', jsonb_build_object('sections', '[]'::jsonb, 'published_at', null)))
on conflict (key) do nothing;
