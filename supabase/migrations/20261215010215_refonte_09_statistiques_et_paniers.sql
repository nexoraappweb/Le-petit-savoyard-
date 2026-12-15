-- CONSOL DÉPÔT — Étape 9 : mesure d'audience et paniers abandonnés, pour l'administration.
-- Choix de conception : aucune donnée personnelle, aucun cookie, aucune adresse IP, aucun
-- identifiant de visiteur persistant. On enregistre une ligne par vue avec seulement la page,
-- le jour, le type d'appareil et le nom d'hôte du site d'origine. C'est suffisant pour piloter
-- la boutique et cela évite d'avoir à demander un consentement de suivi.

-- ===== 1. Vues de pages (agrégat, sans visiteur identifiable) =====
create table if not exists public.page_views (
  id bigint generated always as identity primary key,
  jour date not null default (now() at time zone 'Europe/Paris')::date,
  chemin text not null check (char_length(chemin) between 1 and 200),
  appareil text not null default 'ordinateur' check (appareil in ('mobile', 'tablette', 'ordinateur')),
  origine text check (char_length(origine) <= 120),
  produit text check (char_length(produit) <= 80),
  vu_a timestamptz not null default now()
);
create index if not exists page_views_jour_idx on public.page_views (jour desc, chemin);
create index if not exists page_views_produit_idx on public.page_views (produit) where produit is not null;
comment on table public.page_views is 'Audience du site. Aucune donnée personnelle : ni IP, ni cookie, ni identifiant de visiteur.';
alter table public.page_views enable row level security;

-- ===== 2. Paniers (pour retrouver les paniers abandonnés) =====
create table if not exists public.carts (
  token uuid primary key,
  items jsonb not null default '[]'::jsonb,
  item_count integer not null default 0 check (item_count >= 0),
  total_cents integer not null default 0 check (total_cents >= 0),
  user_id uuid references auth.users (id) on delete set null,
  email text check (char_length(email) <= 254),
  commande_id uuid references public.orders (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists carts_abandon_idx on public.carts (updated_at desc) where commande_id is null;
comment on table public.carts is 'Panier en cours, identifié par un jeton aléatoire. Sert à repérer les paniers abandonnés dans l''administration. L''e-mail n''est renseigné que si le client l''a lui-même saisi.';
alter table public.carts enable row level security;

-- ===== 3. Écriture : par fonction contrôlée uniquement =====
create or replace function public.track_view(p_chemin text, p_appareil text default null,
                                             p_origine text default null, p_produit text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_app text;
begin
  perform private.hit('vue', 400, interval '1 hour');
  if p_chemin is null or char_length(p_chemin) > 200 then return; end if;
  v_app := case when p_appareil in ('mobile', 'tablette', 'ordinateur') then p_appareil else 'ordinateur' end;
  insert into public.page_views (chemin, appareil, origine, produit)
  values (left(p_chemin, 200), v_app, nullif(left(coalesce(p_origine, ''), 120), ''),
          nullif(left(coalesce(p_produit, ''), 80), ''));
end $$;
revoke all on function public.track_view(text, text, text, text) from public;
grant execute on function public.track_view(text, text, text, text) to anon, authenticated;

create or replace function public.save_cart(p_token uuid, p_items jsonb, p_total_cents integer,
                                            p_email text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_mail text;
begin
  perform private.hit('panier', 120, interval '1 hour');
  if p_token is null then return; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then return; end if;
  v_n := jsonb_array_length(p_items);
  if v_n > 60 then return; end if;
  v_mail := lower(nullif(btrim(coalesce(p_email, '')), ''));
  if v_mail is not null and v_mail !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_mail := null; end if;
  if v_n = 0 then delete from public.carts where token = p_token and commande_id is null; return; end if;
  insert into public.carts (token, items, item_count, total_cents, user_id, email, updated_at)
  values (p_token, p_items, v_n, greatest(coalesce(p_total_cents, 0), 0), auth.uid(), v_mail, now())
  on conflict (token) do update
    set items = excluded.items, item_count = excluded.item_count, total_cents = excluded.total_cents,
        user_id = coalesce(excluded.user_id, public.carts.user_id),
        email = coalesce(excluded.email, public.carts.email),
        updated_at = now()
    where public.carts.commande_id is null;
end $$;
revoke all on function public.save_cart(uuid, jsonb, integer, text) from public;
grant execute on function public.save_cart(uuid, jsonb, integer, text) to anon, authenticated;

create or replace function public.cart_ordered(p_token uuid, p_order uuid)
returns void language sql security definer set search_path = '' as $$
  update public.carts set commande_id = p_order, updated_at = now() where token = p_token;
$$;
revoke all on function public.cart_ordered(uuid, uuid) from public;
grant execute on function public.cart_ordered(uuid, uuid) to anon, authenticated;

-- ===== 4. Lecture : administrateurs uniquement =====
create or replace function public.admin_stats(p_jours integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d integer := greatest(1, least(coalesce(p_jours, 30), 365)); v_depuis date;
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  v_depuis := (now() at time zone 'Europe/Paris')::date - (d - 1);
  return jsonb_build_object(
    'jours', d,
    'vues_total', (select count(*) from public.page_views where jour >= v_depuis),
    'vues_par_jour', coalesce((select jsonb_agg(jsonb_build_object('jour', j, 'n', n) order by j)
        from (select jour j, count(*) n from public.page_views where jour >= v_depuis group by 1) s), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('chemin', c, 'n', n) order by n desc)
        from (select chemin c, count(*) n from public.page_views where jour >= v_depuis group by 1 order by 2 desc limit 15) s), '[]'::jsonb),
    'produits', coalesce((select jsonb_agg(jsonb_build_object('produit', p, 'n', n) order by n desc)
        from (select produit p, count(*) n from public.page_views where jour >= v_depuis and produit is not null group by 1 order by 2 desc limit 15) s), '[]'::jsonb),
    'appareils', coalesce((select jsonb_object_agg(appareil, n)
        from (select appareil, count(*) n from public.page_views where jour >= v_depuis group by 1) s), '{}'::jsonb),
    'origines', coalesce((select jsonb_agg(jsonb_build_object('origine', o, 'n', n) order by n desc)
        from (select coalesce(origine, 'accès direct') o, count(*) n from public.page_views where jour >= v_depuis group by 1 order by 2 desc limit 10) s), '[]'::jsonb),
    'paniers_en_cours', (select count(*) from public.carts where commande_id is null and updated_at > now() - interval '2 hours'),
    'paniers_abandonnes', (select count(*) from public.carts where commande_id is null and updated_at <= now() - interval '2 hours'),
    'paniers_valeur_cents', (select coalesce(sum(total_cents), 0) from public.carts where commande_id is null and updated_at <= now() - interval '2 hours'),
    'commandes', (select count(*) from public.orders where not is_test and created_at >= v_depuis),
    'commandes_payees', (select count(*) from public.orders where not is_test and payment_status in ('paid','partially_refunded') and created_at >= v_depuis),
    'ca_cents', (select coalesce(sum(total_cents - refunded_cents), 0) from public.orders where not is_test and payment_status in ('paid','partially_refunded') and created_at >= v_depuis),
    'inscrits_newsletter', (select count(*) from public.newsletter_subscribers),
    'comptes_clients', (select count(*) from public.profiles),
    'avis_a_moderer', (select count(*) from public.reviews where status = 'pending'));
end $$;
revoke all on function public.admin_stats(integer) from public, anon;
grant execute on function public.admin_stats(integer) to authenticated;

create or replace function public.admin_carts(p_limite integer default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'token', c.token, 'articles', c.item_count, 'total_cents', c.total_cents,
      'email', c.email, 'connecte', c.user_id is not null,
      'depuis_minutes', floor(extract(epoch from now() - c.updated_at) / 60)::int,
      'items', c.items) order by c.updated_at desc)
    from (select * from public.carts where commande_id is null
           order by updated_at desc limit greatest(1, least(coalesce(p_limite, 40), 200))) c), '[]'::jsonb);
end $$;
revoke all on function public.admin_carts(integer) from public, anon;
grant execute on function public.admin_carts(integer) to authenticated;
