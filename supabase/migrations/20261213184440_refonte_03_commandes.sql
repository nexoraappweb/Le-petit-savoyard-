-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 3 : modèle de données commandes, paiements, e-mails, avis.
-- Uniquement des ajouts : aucune colonne ni table existante n'est supprimée.

-- ===== Commandes =====
alter table public.orders
  add column if not exists is_test boolean not null default false,
  add column if not exists track_token uuid not null default gen_random_uuid(),
  add column if not exists paid_at timestamptz,
  add column if not exists payment_method text,
  add column if not exists stripe_payment_intent text,
  add column if not exists refunded_cents integer not null default 0,
  add column if not exists dispute_status text,
  add column if not exists carrier text,
  add column if not exists tracking_number text,
  add column if not exists tracking_url text,
  add column if not exists shipped_at timestamptz,
  add column if not exists stock_applied boolean not null default false,
  add column if not exists promo_released boolean not null default false;

create unique index if not exists orders_track_token_key on public.orders (track_token);
create index if not exists orders_payment_status_idx on public.orders (payment_status, created_at);
create index if not exists orders_stripe_session_idx on public.orders (stripe_session_id);
create index if not exists orders_stripe_pi_idx on public.orders (stripe_payment_intent);

-- États de paiement : ajout de « processing » (paiement asynchrone en cours) et « partially_refunded »
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in ('pending', 'processing', 'paid', 'failed', 'refunded', 'partially_refunded'));
alter table public.orders drop constraint if exists orders_refunded_cents_check;
alter table public.orders add constraint orders_refunded_cents_check check (refunded_cents >= 0);
alter table public.orders drop constraint if exists orders_tracking_url_check;
alter table public.orders add constraint orders_tracking_url_check
  check (tracking_url is null or tracking_url ~ '^https://[^\s<>"'']{3,500}$');

comment on column public.orders.is_test is 'Commande de TEST (paiement Stripe en mode test, produit de test). Exclue des statistiques et du stock.';
comment on column public.orders.track_token is 'Jeton secret du lien de suivi envoyé au client (e-mails, page de résultat de paiement).';

-- Identifiant produit du site (site_content.products[].id) mémorisé sur chaque ligne de commande
alter table public.order_items add column if not exists site_id text;
create index if not exists order_items_site_idx on public.order_items (site_id);

-- ===== Catalogue de test (jamais lisible par le public, jamais dans site_content) =====
create table if not exists private.test_catalog (
  id text primary key,
  name text not null,
  price_cents integer not null check (price_cents >= 50),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
revoke all on private.test_catalog from public, anon, authenticated;
insert into private.test_catalog (id, name, price_cents)
values ('test-paiement-stripe', 'TEST PAIEMENT STRIPE', 50)
on conflict (id) do nothing;

-- ===== Journal des événements Stripe (idempotence) =====
create table if not exists public.stripe_events (
  id text primary key,                      -- evt_...
  type text not null,
  livemode boolean not null,
  order_id uuid references public.orders (id) on delete set null,
  status text not null default 'received' check (status in ('received', 'processed', 'ignored', 'error')),
  detail text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists stripe_events_order_idx on public.stripe_events (order_id);
alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;
grant select on public.stripe_events to authenticated;
drop policy if exists stripe_events_admin_read on public.stripe_events;
create policy stripe_events_admin_read on public.stripe_events for select to authenticated using (public.is_admin());

-- ===== File d'envoi des e-mails transactionnels =====
create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete cascade,
  kind text not null check (kind in ('order_paid', 'payment_pending', 'payment_failed', 'order_shipped',
                                       'order_refunded', 'admin_alert', 'test')),
  dedupe_key text not null unique,
  to_email text not null check (char_length(to_email) between 3 and 254),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  provider text,
  provider_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists email_outbox_due_idx on public.email_outbox (status, next_attempt_at);
create index if not exists email_outbox_order_idx on public.email_outbox (order_id);
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;
grant select on public.email_outbox to authenticated;
drop policy if exists email_outbox_admin_read on public.email_outbox;
create policy email_outbox_admin_read on public.email_outbox for select to authenticated using (public.is_admin());
comment on table public.email_outbox is 'E-mails transactionnels à envoyer (une ligne par e-mail, clé de déduplication unique : aucun doublon même si Stripe renvoie un événement).';

-- ===== Avis clients réels (achat vérifié + modération) =====
alter table public.reviews alter column product_id drop not null;
alter table public.reviews
  add column if not exists site_id text,
  add column if not exists order_id uuid references public.orders (id) on delete set null,
  add column if not exists author_name text,
  add column if not exists verified boolean not null default false,
  add column if not exists moderated_at timestamptz;
create unique index if not exists reviews_site_user_key on public.reviews (site_id, user_id) where site_id is not null;
create index if not exists reviews_site_status_idx on public.reviews (site_id, status);
alter table public.reviews drop constraint if exists reviews_body_len_check;
alter table public.reviews add constraint reviews_body_len_check
  check ((body is null or char_length(body) <= 2000) and (title is null or char_length(title) <= 120));
