-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 8 : fonctionnalité de rétractation en ligne.
-- Code de la consommation, art. L. 221-21 (ordonnance n° 2026-2 et décret n° 2026-3), applicable depuis le 19/06/2026 :
-- fonction gratuite, visible et accessible pendant tout le délai, identification du contrat, bouton de confirmation,
-- accusé de réception « dans les plus brefs délais » sur support durable (e-mail) avec la date, l'heure et le contenu.

-- 1. Demandes de rétractation (lecture et suivi réservés aux administrateurs)
create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  order_number text not null,
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  ack_email text not null check (char_length(ack_email) between 3 and 254),
  scope text not null default 'tout' check (scope in ('tout', 'partiel')),
  details text check (char_length(details) <= 1000),
  status text not null default 'recue' check (status in ('recue', 'en_cours', 'remboursee', 'refusee')),
  admin_note text check (char_length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index if not exists withdrawals_order_idx on public.withdrawals (order_id, created_at desc);
comment on table public.withdrawals is 'Demandes de rétractation faites en ligne (bouton « Renoncer au contrat ici »). Conserver : preuve de la demande et de l''accusé de réception.';
alter table public.withdrawals enable row level security;
revoke all on public.withdrawals from public, anon, authenticated;
grant select, update (status, admin_note, handled_at) on public.withdrawals to authenticated;
drop policy if exists withdrawals_admin_read on public.withdrawals;
create policy withdrawals_admin_read on public.withdrawals for select to authenticated using (public.is_admin());
drop policy if exists withdrawals_admin_update on public.withdrawals;
create policy withdrawals_admin_update on public.withdrawals for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 2. Nouveau type d'e-mail : accusé de réception de la rétractation
alter table public.email_outbox drop constraint if exists email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind in ('order_paid', 'payment_pending',
  'payment_failed', 'order_shipped', 'order_refunded', 'admin_alert', 'test', 'withdrawal_ack'));

-- 3. Enregistrement d'une rétractation (visiteur avec le lien de suivi, client connecté, ou numéro + e-mail de la commande)
create or replace function public.request_withdrawal(p_number text, p_token text default null, p_email text default null,
                                                     p_name text default null, p_scope text default 'tout', p_details text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.orders; w public.withdrawals;
  v_num text := upper(btrim(coalesce(p_number, '')));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_scope text := case when p_scope = 'partiel' then 'partiel' else 'tout' end;
  v_details text := nullif(left(btrim(coalesce(p_details, '')), 1000), '');
  v_id uuid; v_at timestamptz;
begin
  perform private.hit('retractation', 10, interval '1 hour');
  if v_num !~ '^[A-Z]{2,5}-[0-9]{4,9}$' then raise exception 'numero_invalide' using errcode = 'P0001'; end if;
  if char_length(v_name) not between 1 and 120 then raise exception 'nom_invalide' using errcode = 'P0001'; end if;
  if v_email <> '' and (v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254) then
    raise exception 'email_invalide' using errcode = 'P0001';
  end if;
  if v_scope = 'partiel' and v_details is null then raise exception 'details_requis' using errcode = 'P0001'; end if;

  select * into o from public.orders where number = v_num;
  if not found or not (
       (coalesce(p_token, '') <> '' and o.track_token::text = lower(btrim(p_token)))
    or (v_email <> '' and v_email = lower(o.email))
    or (auth.uid() is not null and o.user_id = auth.uid())) then
    perform private.hit('retractation_echec', 5, interval '1 hour');
    raise exception 'commande_introuvable' using errcode = 'P0001';
  end if;
  if o.payment_status = 'refunded' then raise exception 'deja_remboursee' using errcode = 'P0001'; end if;
  if o.payment_status not in ('paid', 'partially_refunded', 'processing') then raise exception 'commande_non_payee' using errcode = 'P0001'; end if;
  if v_email = '' then v_email := lower(o.email); end if;

  -- Double clic ou renvoi du formulaire : la même demande récente est renvoyée (un seul accusé)
  select * into w from public.withdrawals where order_id = o.id and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  if found then return jsonb_build_object('ok', true, 'id', w.id, 'recue_le', w.created_at, 'deja', true); end if;

  insert into public.withdrawals (order_id, order_number, customer_name, ack_email, scope, details)
  values (o.id, o.number, v_name, v_email, v_scope, v_details)
  returning id, created_at into v_id, v_at;
  perform private.enqueue_email(o.id, 'withdrawal_ack', 'retractation:' || v_id,
    jsonb_build_object('withdrawal_id', v_id, 'recue_le', v_at, 'nom', v_name, 'portee', v_scope, 'details', v_details, 'email', v_email),
    v_email);
  perform private.alert_admin('retractation:' || v_id, jsonb_build_object('type', 'retractation', 'commande', o.number,
    'nom', v_name, 'email', v_email, 'portee', case when v_scope = 'partiel' then 'une partie : ' || v_details else 'toute la commande' end,
    'recue_le', to_char(v_at at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI')));
  return jsonb_build_object('ok', true, 'id', v_id, 'recue_le', v_at);
end $$;
revoke all on function public.request_withdrawal(text, text, text, text, text, text) from public;
grant execute on function public.request_withdrawal(text, text, text, text, text, text) to anon, authenticated;

-- 4. Information du client (CGV, politique de retour, FAQ) : uniquement si les textes d'origine sont encore en place
insert into public.site_content (key, value)
select 'backup-2026-12-14-avant-retractation', value from public.site_content where key = 'content'
on conflict (key) do nothing;

update public.site_content c set value = jsonb_set(c.value, '{texts}', (
  select jsonb_object_agg(k, case
    when k = 'Page Retours' and v like '%- **Prévenez-nous.** Écrivez à contact@depotconsole.com en indiquant votre numéro de commande, ou utilisez le modèle de formulaire ci-dessous.%'
      then replace(v, '- **Prévenez-nous.** Écrivez à contact@depotconsole.com en indiquant votre numéro de commande, ou utilisez le modèle de formulaire ci-dessous.',
        '- **Prévenez-nous.** En ligne et gratuitement : lien « Renoncer au contrat » en bas de chaque page du site ou page de suivi de votre commande, puis bouton « Confirmer la rétractation ». Un accusé de réception indiquant la date, l’heure et le contenu de votre demande vous est envoyé aussitôt par e-mail. Vous pouvez aussi écrire à contact@depotconsole.com en indiquant votre numéro de commande, ou utiliser le modèle de formulaire ci-dessous.')
    when k = 'Page CGV' and v like '%Pour exercer ce droit, il notifie sa décision par e-mail à contact@depotconsole.com ou par courrier à l’adresse du siège, avec le modèle de formulaire figurant dans la politique de remboursement ou toute déclaration dénuée d’ambiguïté.%'
      then replace(v, 'Pour exercer ce droit, il notifie sa décision par e-mail à contact@depotconsole.com ou par courrier à l’adresse du siège, avec le modèle de formulaire figurant dans la politique de remboursement ou toute déclaration dénuée d’ambiguïté.',
        'Pour exercer ce droit, il utilise gratuitement la fonctionnalité de rétractation en ligne (lien « Renoncer au contrat » présent en bas de chaque page du site et sur la page de suivi de la commande, puis bouton « Confirmer la rétractation ») ; un accusé de réception mentionnant la date, l’heure et le contenu de sa demande lui est alors adressé sans délai par e-mail. Il peut aussi notifier sa décision par e-mail à contact@depotconsole.com ou par courrier à l’adresse du siège, avec le modèle de formulaire figurant dans la politique de remboursement ou toute déclaration dénuée d’ambiguïté.')
    else v end)
  from jsonb_each_text(c.value->'texts') t(k, v)))
where c.key = 'content' and jsonb_typeof(c.value->'texts') = 'object';

update public.site_content c set value = jsonb_set(c.value, '{lists,FAQ}', (
  select jsonb_agg(case
    when q->>0 = 'Puis-je retourner un produit ?' and q->>1 = 'Oui, sous 14 jours. Les produits neufs bénéficient aussi de la garantie légale de conformité de 2 ans.'
      then jsonb_build_array(q->>0, 'Oui, sous 14 jours, sans justification et frais de retour à notre charge. Pour vous rétracter en ligne : lien « Renoncer au contrat » en bas de chaque page ou page de suivi de la commande ; un accusé de réception vous est envoyé par e-mail. Les produits neufs bénéficient aussi de la garantie légale de conformité de 2 ans.')
    else q end order by n)
  from jsonb_array_elements(c.value#>'{lists,FAQ}') with ordinality a(q, n)))
where c.key = 'content' and jsonb_typeof(c.value#>'{lists,FAQ}') = 'array' and jsonb_array_length(c.value#>'{lists,FAQ}') > 0;
