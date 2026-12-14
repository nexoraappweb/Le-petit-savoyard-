-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 5 : fonctions métier (commande, paiement, suivi, e-mails, administration).
-- Les montants sont TOUJOURS calculés en base. Le navigateur n'envoie que des identifiants et des quantités.

create sequence if not exists private.test_order_seq;

create or replace function private.eu_countries() returns text[]
language sql immutable set search_path = '' as $$
  select array['France','Allemagne','Autriche','Belgique','Bulgarie','Chypre','Croatie','Danemark','Espagne','Estonie',
               'Finlande','Grèce','Hongrie','Irlande','Italie','Lettonie','Lituanie','Luxembourg','Malte','Pays-Bas',
               'Pologne','Portugal','République tchèque','Roumanie','Slovaquie','Slovénie','Suède'];
$$;

-- ===================================================================================================
-- 1. Création de commande (remplace create_order côté nouveau site ; create_order reste pour l'ancien site)
-- ===================================================================================================
create or replace function public.place_order(
  p_items jsonb, p_email text, p_name text, p_shipping jsonb, p_promo text default null, p_test boolean default false)
returns table (o_id uuid, o_number text, o_total_cents integer, o_token uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_line record; v_cat jsonb; v_p jsonb; v_price int; v_stock int; v_t private.test_catalog;
  v_promo public.promotions; v_oid uuid := gen_random_uuid(); v_tok uuid := gen_random_uuid(); v_num text;
  v_sub int := 0; v_disc int := 0; v_ship int := 0; v_country text; v_ship_json jsonb;
begin
  perform private.hit('commande', 10, interval '10 minutes');
  perform private.hit('commande_jour', 40, interval '1 day');

  if p_email is null or char_length(p_email) > 254 or p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalide'; end if;
  if coalesce(trim(p_name), '') = '' or char_length(p_name) > 120 then raise exception 'nom_requis'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'panier_vide';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
              where jsonb_typeof(x) <> 'object' or coalesce(x->>'qty', '') !~ '^[0-9]{1,3}$'
                 or coalesce(x->>'slug', x->>'product_id', '') !~ '^[A-Za-z0-9._-]{1,80}$') then
    raise exception 'quantite_invalide';
  end if;

  -- Adresse de livraison : champs connus uniquement, pays livrés uniquement, CGV acceptées obligatoirement
  if jsonb_typeof(p_shipping) is distinct from 'object' then raise exception 'adresse_invalide'; end if;
  v_country := coalesce(nullif(trim(p_shipping->>'pays'), ''), 'France');
  if not (v_country = any (private.eu_countries())) then raise exception 'pays_non_livre'; end if;
  if coalesce(trim(p_shipping->>'adresse'), '') = '' or coalesce(trim(p_shipping->>'code_postal'), '') = ''
     or coalesce(trim(p_shipping->>'ville'), '') = '' or char_length(p_shipping->>'adresse') > 200
     or char_length(p_shipping->>'code_postal') > 20 or char_length(p_shipping->>'ville') > 100 then
    raise exception 'adresse_invalide';
  end if;
  if jsonb_typeof(p_shipping->'cgv_acceptees') is distinct from 'object' then raise exception 'cgv_requises'; end if;
  v_ship_json := jsonb_strip_nulls(jsonb_build_object(
    'adresse', trim(p_shipping->>'adresse'),
    'complement', nullif(left(trim(coalesce(p_shipping->>'complement', '')), 200), ''),
    'code_postal', trim(p_shipping->>'code_postal'),
    'ville', trim(p_shipping->>'ville'),
    'pays', v_country,
    'telephone', nullif(left(regexp_replace(coalesce(p_shipping->>'telephone', ''), '[^0-9+ .()-]', '', 'g'), 30), ''),
    'cgv_acceptees', jsonb_build_object('version', left(coalesce(p_shipping#>>'{cgv_acceptees,version}', ''), 20),
                                        'le', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))));

  if p_test then
    -- Paiement de TEST : administrateurs uniquement, produits du catalogue de test uniquement, aucun code promo
    if not public.is_admin() then raise exception 'acces_refuse'; end if;
    v_num := 'TEST-' || lpad(nextval('private.test_order_seq')::text, 6, '0');
  else
    v_num := 'NY-' || lpad(nextval('public.order_seq')::text, 6, '0');
    if coalesce(trim(p_promo), '') <> '' then
      select * into v_promo from public.promotions
       where code = upper(trim(p_promo)) and active
         and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
         and (max_uses is null or used_count < max_uses);
      if not found then raise exception 'code_promo_invalide'; end if;
    end if;
  end if;

  insert into public.orders (id, number, user_id, email, customer_name, shipping_address, promo_code, is_test, track_token)
  values (v_oid, v_num, auth.uid(), lower(trim(p_email)), trim(p_name), v_ship_json, v_promo.code, p_test, v_tok);

  if not p_test then
    select value into v_cat from public.site_content where key = 'content';
    if v_cat is null or jsonb_typeof(v_cat->'products') is distinct from 'array' then raise exception 'catalogue_indisponible'; end if;
  end if;

  -- Quantités regroupées par produit (un même produit sur deux lignes ne contourne pas le contrôle de stock)
  for v_line in
    select coalesce(x->>'slug', x->>'product_id') as slug, sum((x->>'qty')::int) as qty
      from jsonb_array_elements(p_items) x group by 1
  loop
    if v_line.qty < 1 or v_line.qty > 20 then raise exception 'quantite_invalide'; end if;
    if p_test then
      select * into v_t from private.test_catalog where id = v_line.slug and active;
      if not found then raise exception 'produit_introuvable'; end if;
      if v_line.qty > 5 then raise exception 'quantite_invalide'; end if;
      insert into public.order_items (order_id, product_id, site_id, name, unit_price_cents, quantity)
      values (v_oid, null, v_t.id, v_t.name, v_t.price_cents, v_line.qty);
      v_sub := v_sub + v_t.price_cents * v_line.qty;
    else
      v_p := null;
      select p into v_p from jsonb_array_elements(v_cat->'products') p where p->>'id' = v_line.slug limit 1;
      if v_p is null then raise exception 'produit_introuvable'; end if;
      if coalesce(v_p->>'price', '') !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'produit_indisponible'; end if;
      v_price := round((v_p->>'price')::numeric * 100)::int;
      if v_price <= 0 then raise exception 'produit_indisponible'; end if;
      v_stock := case when coalesce(v_p->>'stock', '') ~ '^-?[0-9]+$' then (v_p->>'stock')::int else 0 end;
      if v_stock < v_line.qty then raise exception 'stock_insuffisant'; end if;
      insert into public.order_items (order_id, product_id, site_id, name, unit_price_cents, quantity)
      values (v_oid, null, v_line.slug, coalesce(left(v_p->>'name', 250), v_line.slug), v_price, v_line.qty);
      v_sub := v_sub + v_price * v_line.qty;
    end if;
  end loop;

  if v_promo.id is not null then
    v_disc := least(v_sub, coalesce(v_sub * v_promo.percent_off / 100, v_promo.amount_off_cents, 0));
    update public.promotions set used_count = used_count + 1 where id = v_promo.id;
    insert into public.promotion_usage (promotion_id, user_id, order_id) values (v_promo.id, auth.uid(), v_oid);
  end if;

  if not p_test then
    select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::int else 0 end into v_ship
      from public.site_content where key = 'shipping_cents';
    v_ship := greatest(coalesce(v_ship, 0), 0);
  end if;

  update public.orders set subtotal_cents = v_sub, discount_cents = v_disc, shipping_cents = v_ship,
                           total_cents = v_sub - v_disc + v_ship
   where id = v_oid;

  if v_sub - v_disc + v_ship < 50 then raise exception 'montant_trop_faible'; end if;
  return query select v_oid, v_num, v_sub - v_disc + v_ship, v_tok;
end $$;
revoke all on function public.place_order(jsonb, text, text, jsonb, text, boolean) from public;
grant execute on function public.place_order(jsonb, text, text, jsonb, text, boolean) to anon, authenticated, service_role;

-- ===================================================================================================
-- 2. État d'une commande pour le client (page de résultat de paiement, lien de suivi des e-mails)
-- ===================================================================================================
create or replace function public.order_status_public(p_number text, p_token uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v jsonb;
begin
  perform private.hit('suivi_jeton', 120, interval '10 minutes');
  select * into o from public.orders where number = upper(trim(p_number)) and track_token = p_token;
  if not found then return null; end if;
  select jsonb_build_object(
    'number', o.number, 'status', o.status, 'payment_status', o.payment_status, 'is_test', o.is_test,
    'created_at', o.created_at, 'paid_at', o.paid_at, 'shipped_at', o.shipped_at,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents, 'shipping_cents', o.shipping_cents,
    'total_cents', o.total_cents, 'refunded_cents', o.refunded_cents, 'promo_code', o.promo_code,
    'customer_name', o.customer_name,
    'shipping', jsonb_build_object('ville', o.shipping_address->>'ville', 'code_postal', o.shipping_address->>'code_postal',
                                   'pays', o.shipping_address->>'pays'),
    'carrier', o.carrier, 'tracking_number', o.tracking_number, 'tracking_url', o.tracking_url,
    'payable', (o.payment_status in ('pending', 'failed') and o.created_at > now() - interval '48 hours'
                and o.status in ('confirmed', 'cancelled') and not o.is_test),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity,
                                                           'unit_price_cents', i.unit_price_cents, 'site_id', i.site_id)
                                        order by i.name)
                         from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  into v;
  return v;
end $$;
revoke all on function public.order_status_public(text, uuid) from public;
grant execute on function public.order_status_public(text, uuid) to anon, authenticated, service_role;

-- Suivi par numéro + e-mail (ancien formulaire) : même résultat qu'avant, désormais limité contre l'énumération
create or replace function public.track_order(p_number text, p_email text)
returns table (number text, status public.order_status, created_at timestamptz, total_cents integer,
               customer_name text, shipping_address jsonb, items jsonb)
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.hit('suivi', 20, interval '10 minutes');
  perform private.hit('suivi_numero', 10, interval '1 hour', 'n:' || upper(trim(coalesce(p_number, ''))));
  return query
  select o.number, o.status, o.created_at, o.total_cents, o.customer_name, o.shipping_address,
         coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity))
                     from public.order_items i where i.order_id = o.id), '[]'::jsonb)
    from public.orders o
   where o.number = upper(trim(p_number)) and o.email = lower(trim(p_email));
end $$;

-- ===================================================================================================
-- 3. E-mails : mise en file (déduplication par clé unique)
-- ===================================================================================================
create or replace function private.enqueue_email(p_order uuid, p_kind text, p_dedupe text, p_payload jsonb default '{}'::jsonb,
                                                 p_to text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_to text;
begin
  v_to := coalesce(p_to, (select email from public.orders where id = p_order));
  if v_to is null then return; end if;
  insert into public.email_outbox (order_id, kind, dedupe_key, to_email, payload)
  values (p_order, p_kind, p_dedupe, v_to, coalesce(p_payload, '{}'::jsonb))
  on conflict (dedupe_key) do nothing;
end $$;

create or replace function private.admin_email() returns text
language sql stable security definer set search_path = '' as $$
  -- Ordre : adresse d'alerte choisie dans l'admin, sinon e-mail de connexion du premier administrateur, sinon contact boutique
  select coalesce(
    nullif((select value->'company'->>'email_admin' from public.site_content where key = 'settings'), ''),
    (select u.email from public.admins a join auth.users u on u.id = a.user_id order by a.created_at limit 1),
    nullif((select value->'company'->>'email' from public.site_content where key = 'settings'), ''));
$$;

create or replace function private.alert_admin(p_dedupe text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_to text := private.admin_email();
begin
  if v_to is null then return; end if;
  perform private.enqueue_email(null, 'admin_alert', 'alert:' || p_dedupe, p_payload, v_to);
end $$;

-- ===================================================================================================
-- 4. Effets d'un paiement (appelés par la fonction Edge stripe-webhook avec la clé service_role)
-- ===================================================================================================
-- Stock : décrémenté une seule fois, au paiement confirmé (jamais pour une commande de test)
create or replace function private.apply_stock(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_line record; v_content jsonb; v_idx int;
begin
  if (select stock_applied or is_test from public.orders where id = p_order) then return; end if;
  select value into v_content from public.site_content where key = 'content' for update;
  if v_content is null then return; end if;
  for v_line in
    select coalesce(i.site_id, (select p->>'id' from jsonb_array_elements(v_content->'products') p
                                 where trim(p->>'name') = trim(i.name) limit 1)) as sid, sum(i.quantity)::int as qty
      from public.order_items i where i.order_id = p_order group by 1
  loop
    if v_line.sid is null then continue; end if;
    v_idx := null;
    select (ord - 1)::int into v_idx from jsonb_array_elements(v_content->'products') with ordinality as t(p, ord)
     where p->>'id' = v_line.sid limit 1;
    if v_idx is null then continue; end if;
    v_content := jsonb_set(v_content, array['products', v_idx::text, 'stock'],
      to_jsonb(greatest(0, coalesce(case when (v_content#>>array['products', v_idx::text, 'stock']) ~ '^-?[0-9]+$'
                                          then (v_content#>>array['products', v_idx::text, 'stock'])::int end, 0) - v_line.qty)));
  end loop;
  update public.site_content set value = v_content where key = 'content';
  update public.orders set stock_applied = true where id = p_order;
end $$;

-- Code promo : la réservation est libérée si le paiement n'aboutit pas
create or replace function private.release_promo(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_pid uuid;
begin
  if (select promo_released from public.orders where id = p_order) then return; end if;
  for v_pid in delete from public.promotion_usage where order_id = p_order returning promotion_id loop
    update public.promotions set used_count = greatest(0, used_count - 1) where id = v_pid;
  end loop;
  update public.orders set promo_released = true where id = p_order;
end $$;

create or replace function public.svc_payment_succeeded(p_order uuid, p_session text, p_payment_intent text,
  p_amount integer, p_currency text, p_method text, p_livemode boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'commande_introuvable'; end if;
  if o.payment_status in ('paid', 'refunded', 'partially_refunded') then return 'deja_payee'; end if;
  if p_livemode = o.is_test then
    perform private.alert_admin('mode:' || o.id, jsonb_build_object('type', 'incoherence_mode', 'order', o.number));
    return 'mode_incoherent';
  end if;
  if lower(coalesce(p_currency, '')) <> 'eur' or p_amount is distinct from o.total_cents then
    perform private.alert_admin('montant:' || o.id, jsonb_build_object('type', 'montant_incoherent', 'order', o.number,
                                'attendu', o.total_cents, 'recu', p_amount, 'devise', p_currency));
    return 'montant_incoherent';
  end if;
  update public.orders
     set payment_status = 'paid', paid_at = now(), stripe_session_id = coalesce(p_session, stripe_session_id),
         stripe_payment_intent = coalesce(p_payment_intent, stripe_payment_intent), payment_method = left(p_method, 40),
         status = case when status = 'cancelled' then 'confirmed' else status end
   where id = o.id;
  -- Une commande annulée puis payée (paiement tardif) retrouve sa réservation de code promo
  if o.promo_released then
    insert into public.promotion_usage (promotion_id, user_id, order_id)
      select p.id, o.user_id, o.id from public.promotions p where p.code = o.promo_code;
    update public.promotions set used_count = used_count + 1 where code = o.promo_code;
    update public.orders set promo_released = false where id = o.id;
  end if;
  perform private.apply_stock(o.id);
  perform private.enqueue_email(o.id, 'order_paid', 'paid:' || o.id);
  return 'ok';
end $$;

create or replace function public.svc_payment_processing(p_order uuid, p_session text) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'commande_introuvable'; end if;
  if o.payment_status not in ('pending', 'failed') then return 'ignore'; end if;
  update public.orders set payment_status = 'processing', stripe_session_id = coalesce(p_session, stripe_session_id),
                           status = case when status = 'cancelled' then 'confirmed' else status end
   where id = o.id;
  perform private.enqueue_email(o.id, 'payment_pending', 'pending:' || o.id);
  return 'ok';
end $$;

create or replace function public.svc_payment_failed(p_order uuid, p_session text, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'commande_introuvable'; end if;
  if o.payment_status not in ('pending', 'processing') then return 'ignore'; end if;
  -- Une session expirée qui n'est plus la session en cours ne doit pas annuler la commande
  if p_session is not null and o.stripe_session_id is not null and o.stripe_session_id <> p_session then return 'ancienne_session'; end if;
  update public.orders set payment_status = 'failed', status = 'cancelled' where id = o.id;
  perform private.release_promo(o.id);
  perform private.enqueue_email(o.id, 'payment_failed', 'failed:' || o.id || ':' || coalesce(p_session, 'x'),
                                jsonb_build_object('reason', left(coalesce(p_reason, ''), 60)));
  return 'ok';
end $$;

create or replace function public.svc_refund(p_order uuid, p_charge text, p_refunded_total integer) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_new int; v_delta int;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'commande_introuvable'; end if;
  if o.payment_status not in ('paid', 'partially_refunded', 'refunded') then return 'ignore'; end if;
  v_new := least(greatest(coalesce(p_refunded_total, 0), 0), o.total_cents);
  if v_new <= o.refunded_cents then return 'deja_traite'; end if;
  v_delta := v_new - o.refunded_cents;
  update public.orders set refunded_cents = v_new,
         payment_status = case when v_new >= o.total_cents then 'refunded' else 'partially_refunded' end
   where id = o.id;
  perform private.enqueue_email(o.id, 'order_refunded', 'refund:' || o.id || ':' || v_new,
                                jsonb_build_object('amount_cents', v_delta, 'refunded_total_cents', v_new,
                                                   'full', v_new >= o.total_cents));
  return 'ok';
end $$;

create or replace function public.svc_dispute(p_order uuid, p_dispute text, p_status text, p_amount integer) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if not found then return 'commande_introuvable'; end if;
  update public.orders set dispute_status = left(p_status, 40) where id = o.id;
  perform private.alert_admin('litige:' || p_dispute || ':' || coalesce(p_status, ''),
    jsonb_build_object('type', 'litige', 'order', o.number, 'status', p_status, 'amount_cents', p_amount));
  return 'ok';
end $$;

-- Reprise du paiement d'une commande dont le paiement a échoué (moins de 48 h, promo encore valable)
create or replace function public.svc_reopen_for_payment(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_promo public.promotions;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'commande_introuvable'; end if;
  if o.payment_status = 'pending' then return 'ok'; end if;
  if o.payment_status <> 'failed' or o.created_at < now() - interval '48 hours' then return 'commande_non_payable'; end if;
  if o.promo_code is not null and o.promo_released then
    select * into v_promo from public.promotions
     where code = o.promo_code and active and (ends_at is null or ends_at >= now())
       and (max_uses is null or used_count < max_uses);
    if not found then return 'promo_expiree'; end if;
    insert into public.promotion_usage (promotion_id, user_id, order_id) values (v_promo.id, o.user_id, o.id);
    update public.promotions set used_count = used_count + 1 where id = v_promo.id;
  end if;
  update public.orders set payment_status = 'pending', status = 'confirmed', promo_released = false where id = o.id;
  return 'ok';
end $$;

create or replace function public.svc_event_seen(p_id text, p_type text, p_livemode boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  insert into public.stripe_events (id, type, livemode) values (p_id, p_type, p_livemode)
  on conflict (id) do nothing;
  select status into v_status from public.stripe_events where id = p_id;
  return v_status;  -- 'received' = à traiter ; 'processed' / 'ignored' = déjà traité (doublon Stripe)
end $$;

create or replace function public.svc_event_done(p_id text, p_status text, p_order uuid, p_detail text) returns void
language sql security definer set search_path = '' as $$
  update public.stripe_events set status = p_status, order_id = coalesce(p_order, order_id),
         detail = left(p_detail, 300), processed_at = now()
   where id = p_id;
$$;

-- ===================================================================================================
-- 5. File d'envoi : réservation d'un lot et résultat (worker e-mail)
-- ===================================================================================================
create or replace function public.svc_email_claim(p_limit integer default 10) returns setof public.email_outbox
language plpgsql security definer set search_path = '' as $$
begin
  -- Les envois restés « sending » plus de 10 minutes (worker interrompu) redeviennent disponibles
  update public.email_outbox set status = 'pending'
   where status = 'sending' and next_attempt_at < now() - interval '10 minutes';
  return query
  update public.email_outbox e set status = 'sending', attempts = e.attempts + 1, next_attempt_at = now()
   where e.id in (select id from public.email_outbox
                   where status = 'pending' and next_attempt_at <= now()
                   order by created_at limit greatest(1, least(p_limit, 50))
                   for update skip locked)
  returning e.*;
end $$;

create or replace function public.svc_email_result(p_id uuid, p_ok boolean, p_provider text, p_provider_id text,
                                                   p_error text, p_retry_later boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.email_outbox; v_delay interval;
begin
  select * into e from public.email_outbox where id = p_id for update;
  if not found then return; end if;
  if p_ok then
    update public.email_outbox set status = 'sent', sent_at = now(), provider = p_provider, provider_id = left(p_provider_id, 200),
                                   last_error = null where id = p_id;
    return;
  end if;
  if p_retry_later then
    -- Fournisseur non configuré : on patiente sans consommer de tentative
    update public.email_outbox set status = 'pending', attempts = greatest(0, attempts - 1),
                                   next_attempt_at = now() + interval '15 minutes', last_error = left(p_error, 300)
     where id = p_id;
    return;
  end if;
  v_delay := (array[interval '1 minute', interval '5 minutes', interval '30 minutes', interval '2 hours', interval '6 hours'])[least(e.attempts, 5)];
  if e.attempts >= 6 then
    update public.email_outbox set status = 'failed', last_error = left(p_error, 300) where id = p_id;
    if e.kind <> 'admin_alert' then
      perform private.alert_admin('email:' || e.id, jsonb_build_object('type', 'email_echec', 'kind', e.kind,
                                  'order_id', e.order_id, 'error', left(p_error, 200)));
    end if;
  else
    update public.email_outbox set status = 'pending', next_attempt_at = now() + v_delay, last_error = left(p_error, 300)
     where id = p_id;
  end if;
end $$;

-- Données nécessaires au rendu d'un e-mail (commande + lignes + réglages boutique)
create or replace function public.svc_email_context(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order', (select to_jsonb(o) - 'user_id' from public.orders o where o.id = p_order),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity,
                                        'unit_price_cents', i.unit_price_cents) order by i.name)
                         from public.order_items i where i.order_id = p_order), '[]'::jsonb),
    'settings', coalesce((select value from public.site_content where key = 'settings'), '{}'::jsonb));
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.svc_payment_succeeded(uuid,text,text,integer,text,text,boolean)',
    'public.svc_payment_processing(uuid,text)', 'public.svc_payment_failed(uuid,text,text)',
    'public.svc_refund(uuid,text,integer)', 'public.svc_dispute(uuid,text,text,integer)',
    'public.svc_reopen_for_payment(uuid)', 'public.svc_event_seen(text,text,boolean)',
    'public.svc_event_done(text,text,uuid,text)', 'public.svc_email_claim(integer)',
    'public.svc_email_result(uuid,boolean,text,text,text,boolean)', 'public.svc_email_context(uuid)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ===================================================================================================
-- 5 bis. Lectures de service pour les fonctions Edge (clé service_role uniquement)
-- ===================================================================================================
create or replace function public.svc_checkout_load(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when o.id is null then null else jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'number', o.number, 'email', o.email, 'user_id', o.user_id, 'status', o.status,
       'payment_status', o.payment_status, 'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents,
       'shipping_cents', o.shipping_cents, 'total_cents', o.total_cents, 'promo_code', o.promo_code, 'is_test', o.is_test,
       'track_token', o.track_token, 'stripe_session_id', o.stripe_session_id,
       'age_seconds', floor(extract(epoch from now() - o.created_at))::int),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'unit_price_cents', i.unit_price_cents,
                                         'quantity', i.quantity, 'site_id', i.site_id) order by i.name)
                         from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'catalog', coalesce((select jsonb_agg(jsonb_build_object('site_id', c.site_id, 'name', c.name, 'price_cents', c.price_cents,
                                           'stripe_product_id', c.stripe_product_id, 'stripe_price_id', c.stripe_price_id))
                           from public.stripe_catalog c), '[]'::jsonb),
    'settings', coalesce((select value from public.site_content where key = 'settings'), '{}'::jsonb)) end
  from (select 1) d left join public.orders o on o.id = p_order;
$$;

create or replace function public.svc_order_id_for(p_number text, p_token uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.orders where number = upper(trim(p_number)) and track_token = p_token;
$$;

create or replace function public.svc_checkout_set_session(p_order uuid, p_session text) returns void
language sql security definer set search_path = '' as $$
  update public.orders set stripe_session_id = p_session where id = p_order and payment_status = 'pending';
$$;

create or replace function public.svc_is_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = p_user);
$$;

create or replace function public.svc_order_for_payment_intent(p_pi text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.orders where stripe_payment_intent = p_pi order by created_at desc limit 1;
$$;

create or replace function public.svc_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.site_content where key = 'settings'), '{}'::jsonb);
$$;

create or replace function public.svc_admin_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'emails', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.email_outbox group by 1) s),
    'emails_en_attente_fournisseur', (select count(*) from public.email_outbox where status = 'pending' and last_error like 'fournisseur_non_configure%'),
    'dernier_evenement_stripe', (select max(received_at) from public.stripe_events),
    'evenements_en_erreur', (select count(*) from public.stripe_events where status = 'error'),
    'commandes', (select jsonb_object_agg(payment_status, n) from (select payment_status, count(*) n from public.orders where not is_test group by 1) s),
    'commandes_test', (select count(*) from public.orders where is_test),
    'produit_test_actif', (select exists (select 1 from private.test_catalog where active)),
    'taches_planifiees', (select coalesce(jsonb_agg(jobname order by jobname), '[]'::jsonb) from cron.job where jobname like 'cd-%'),
    'avis_a_moderer', (select count(*) from public.reviews where status = 'pending'),
    'messages_non_traites', (select count(*) from public.contact_messages where not handled));
$$;

-- E-mail de test déclenché depuis l'administration
create or replace function public.svc_enqueue_test_email(p_to text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_to !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalide'; end if;
  perform private.enqueue_email(null, 'test', 'test:' || p_to || ':' || to_char(now(), 'YYYYMMDDHH24MISS'),
                                jsonb_build_object('type', 'test'), p_to);
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.svc_checkout_load(uuid)', 'public.svc_checkout_set_session(uuid,text)', 'public.svc_order_id_for(text,uuid)',
    'public.svc_is_admin(uuid)', 'public.svc_order_for_payment_intent(text)', 'public.svc_settings()',
    'public.svc_admin_health()', 'public.svc_enqueue_test_email(text)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ===================================================================================================
-- 6. Expédition : e-mail automatique quand une commande payée passe au statut « expédiée »
-- ===================================================================================================
create or replace function private.tg_order_shipped() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'shipped' and old.status is distinct from 'shipped'
     and new.payment_status in ('paid', 'partially_refunded') then
    new.shipped_at := coalesce(new.shipped_at, now());
    perform private.enqueue_email(new.id, 'order_shipped', 'shipped:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists trg_order_shipped on public.orders;
create trigger trg_order_shipped before update of status on public.orders
  for each row execute function private.tg_order_shipped();

-- Message de contact : alerte e-mail au service client
create or replace function private.tg_contact_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.alert_admin('contact:' || new.id, jsonb_build_object('type', 'contact', 'name', new.name,
    'email', new.email, 'order_number', new.order_number, 'message', left(new.message, 2000)));
  return null;
end $$;
drop trigger if exists trg_contact_alert on public.contact_messages;
create trigger trg_contact_alert after insert on public.contact_messages
  for each row execute function private.tg_contact_alert();

-- ===================================================================================================
-- 7. Administration (droits vérifiés en base, pas seulement dans l'interface)
-- ===================================================================================================
create or replace function public.admin_set_tracking(p_number text, p_carrier text, p_tracking_number text,
                                                     p_tracking_url text, p_mark_shipped boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  select * into o from public.orders where number = upper(trim(p_number)) for update;
  if not found then raise exception 'commande_introuvable'; end if;
  if p_tracking_url is not null and p_tracking_url <> ''
     and (p_tracking_url !~ '^https://[^\s<>"'']+$' or char_length(p_tracking_url) > 500) then
    raise exception 'lien_suivi_invalide';
  end if;
  if p_mark_shipped and o.payment_status not in ('paid', 'partially_refunded') then raise exception 'commande_non_payee'; end if;
  update public.orders
     set carrier = nullif(left(trim(coalesce(p_carrier, '')), 60), ''),
         tracking_number = nullif(left(trim(coalesce(p_tracking_number, '')), 80), ''),
         tracking_url = nullif(trim(coalesce(p_tracking_url, '')), ''),
         status = case when p_mark_shipped and status in ('confirmed', 'preparing') then 'shipped' else status end
   where id = o.id;
end $$;
revoke all on function public.admin_set_tracking(text, text, text, text, boolean) from public, anon;
grant execute on function public.admin_set_tracking(text, text, text, text, boolean) to authenticated;

create or replace function public.admin_email_retry(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  update public.email_outbox set status = 'pending', next_attempt_at = now(), attempts = 0 where id = p_id and status in ('failed', 'pending');
end $$;
revoke all on function public.admin_email_retry(uuid) from public, anon;
grant execute on function public.admin_email_retry(uuid) to authenticated;

create or replace function public.admin_review_moderate(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  update public.reviews set status = case when p_approve then 'approved'::public.review_status else 'rejected'::public.review_status end,
                            moderated_at = now()
   where id = p_id;
end $$;
revoke all on function public.admin_review_moderate(uuid, boolean) from public, anon;
grant execute on function public.admin_review_moderate(uuid, boolean) to authenticated;

-- Tableau de bord de configuration (partie base de données)
create or replace function public.admin_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  return jsonb_build_object(
    'emails', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.email_outbox group by 1) s),
    'emails_en_attente_fournisseur', (select count(*) from public.email_outbox where status = 'pending' and last_error like 'fournisseur_non_configure%'),
    'dernier_evenement_stripe', (select max(received_at) from public.stripe_events),
    'evenements_en_erreur', (select count(*) from public.stripe_events where status = 'error'),
    'commandes', (select jsonb_object_agg(payment_status, n) from (select payment_status, count(*) n from public.orders where not is_test group by 1) s),
    'commandes_test', (select count(*) from public.orders where is_test),
    'produit_test_actif', (select exists (select 1 from private.test_catalog where active)),
    'taches_planifiees', (select coalesce(jsonb_agg(jobname), '[]'::jsonb) from cron.job where jobname like 'cd-%'),
    'avis_a_moderer', (select count(*) from public.reviews where status = 'pending'),
    'messages_non_traites', (select count(*) from public.contact_messages where not handled));
end $$;
revoke all on function public.admin_health() from public, anon;
grant execute on function public.admin_health() to authenticated;
