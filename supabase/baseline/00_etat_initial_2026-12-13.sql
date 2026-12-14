-- CONSOL DÉPÔT — État de la base AVANT la refonte (relevé le 13/12/2026 sur le projet « Console depot »,
-- réf. wrwezdqaaeuhptnlaofq). Reconstitué depuis le catalogue PostgreSQL : tables, contraintes, politiques RLS,
-- fonctions et déclencheurs. Sert de référence documentaire et de base aux tests locaux. Les migrations
-- 01_tables … stripe_catalog listées dans supabase_migrations restent la source historique.

do $$ begin
  if not exists (select 1 from pg_type where typname = 'order_status') then
    create type public.order_status as enum ('confirmed','preparing','shipped','out_for_delivery','delivered','cancelled');
  end if;
  if not exists (select 1 from pg_type where typname = 'review_status') then
    create type public.review_status as enum ('pending','approved','rejected');
  end if;
  if not exists (select 1 from pg_type where typname = 'return_status') then
    create type public.return_status as enum ('requested','approved','received','refunded','rejected');
  end if;
end $$;

create sequence if not exists public.order_seq;

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now());
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text, full_name text, phone text, marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade,
  label text, full_name text not null, line1 text not null, line2 text, postal_code text not null, city text not null,
  country text not null default 'FR', phone text, is_default boolean not null default false, created_at timestamptz not null default now());
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null, family text,
  position integer not null default 0, created_at timestamptz not null default now());
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null,
  category_id uuid references public.categories (id) on delete set null, family text, description text, specs text,
  compat text, box text, price_cents integer not null check (price_cents >= 0),
  was_price_cents integer check (was_price_cents is null or was_price_cents >= 0), stock integer not null default 0 check (stock >= 0),
  images text[] not null default '{}', active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(), code text not null unique check (code = upper(code)),
  percent_off integer check (percent_off >= 1 and percent_off <= 100), amount_off_cents integer check (amount_off_cents > 0),
  active boolean not null default true, starts_at timestamptz, ends_at timestamptz, max_uses integer,
  used_count integer not null default 0, created_at timestamptz not null default now());
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(), number text not null unique, user_id uuid references auth.users (id) on delete set null,
  email text not null, customer_name text not null, shipping_address jsonb not null default '{}'::jsonb,
  status public.order_status not null default 'confirmed',
  payment_status text not null default 'pending' constraint orders_payment_status_check check (payment_status = any (array['pending','paid','failed','refunded'])),
  stripe_session_id text, promo_code text, subtotal_cents integer not null default 0, discount_cents integer not null default 0,
  shipping_cents integer not null default 0, total_cents integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists orders_user_idx on public.orders (user_id);
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null, name text not null,
  unit_price_cents integer not null, quantity integer not null check (quantity > 0));
create index if not exists order_items_order_idx on public.order_items (order_id);
create table if not exists public.promotion_usage (
  id uuid primary key default gen_random_uuid(), promotion_id uuid not null references public.promotions (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null, order_id uuid not null references public.orders (id) on delete cascade,
  used_at timestamptz not null default now());
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade, rating integer not null check (rating >= 1 and rating <= 5),
  title text, body text, status public.review_status not null default 'pending', created_at timestamptz not null default now(),
  unique (product_id, user_id));
create table if not exists public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade, product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(), primary key (user_id, product_id));
create table if not exists public.returns (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade, reason text not null,
  status public.return_status not null default 'requested', created_at timestamptz not null default now());
create table if not exists public.site_content (key text primary key, value jsonb, updated_at timestamptz not null default now());
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(), name text not null check (char_length(name) <= 120),
  email text not null check (char_length(email) <= 200), order_number text check (char_length(order_number) <= 40),
  message text not null check (char_length(message) >= 1 and char_length(message) <= 5000), handled boolean not null default false,
  created_at timestamptz not null default now());
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(), email text not null unique check (char_length(email) <= 200),
  created_at timestamptz not null default now());
create table if not exists public.bot_messages (
  id bigint generated always as identity primary key, conv uuid not null,
  role text not null check (role in ('client','bot')), body text not null check (char_length(body) <= 2000),
  user_id uuid default auth.uid(), email text default (auth.jwt() ->> 'email'), created_at timestamptz not null default now());
create table if not exists public.stripe_catalog (
  site_id text primary key, name text not null, price_cents integer not null check (price_cents >= 0),
  stripe_product_id text not null unique, stripe_price_id text not null unique, created_at timestamptz not null default now());

do $$ declare t text; begin
  foreach t in array array['admins','profiles','addresses','categories','products','promotions','orders','order_items',
    'promotion_usage','reviews','favorites','returns','site_content','contact_messages','newsletter_subscribers','bot_messages','stripe_catalog']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;
revoke all on public.stripe_catalog from anon, authenticated;
revoke all on public.bot_messages from anon, authenticated;
grant insert (conv, role, body) on public.bot_messages to anon, authenticated;
grant select, delete on public.bot_messages to authenticated;

-- ===== Fonctions =====
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
create or replace function public.set_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create or replace function public.check_promo(p_code text) returns table (percent_off integer, amount_off_cents integer)
language sql stable security definer set search_path = '' as $$
  select p.percent_off, p.amount_off_cents from public.promotions p
  where p.code = upper(trim(p_code)) and p.active
    and (p.starts_at is null or p.starts_at <= now()) and (p.ends_at is null or p.ends_at >= now())
    and (p.max_uses is null or p.used_count < p.max_uses);
$$;
create or replace function public.create_order(p_items jsonb, p_email text, p_name text, p_shipping jsonb, p_promo text default null::text)
returns table (o_id uuid, o_number text, o_total_cents integer) language plpgsql security definer set search_path = '' as $function$
declare
  v_item jsonb; v_cat jsonb; v_p jsonb; v_pid text; v_qty int; v_stock int; v_price int;
  v_promo public.promotions;
  v_oid uuid := gen_random_uuid();
  v_num text := 'NY-' || lpad(nextval('public.order_seq')::text, 6, '0');
  v_sub int := 0; v_disc int := 0; v_ship int := 0;
begin
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalide'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'nom_requis'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'panier_vide';
  end if;
  select value into v_cat from public.site_content where key = 'content';
  if v_cat is null or jsonb_typeof(v_cat->'products') is distinct from 'array' then
    raise exception 'catalogue_indisponible';
  end if;
  if coalesce(trim(p_promo), '') <> '' then
    select * into v_promo from public.promotions
    where code = upper(trim(p_promo)) and active
      and (starts_at is null or starts_at <= now())
      and (ends_at is null or ends_at >= now())
      and (max_uses is null or used_count < max_uses);
    if not found then raise exception 'code_promo_invalide'; end if;
  end if;
  insert into public.orders (id, number, user_id, email, customer_name, shipping_address, promo_code)
  values (v_oid, v_num, auth.uid(), lower(trim(p_email)), trim(p_name),
          coalesce(p_shipping, '{}'::jsonb), v_promo.code);
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 20 then raise exception 'quantite_invalide'; end if;
    v_pid := coalesce(v_item->>'slug', v_item->>'product_id');
    v_p := null;
    select p into v_p from jsonb_array_elements(v_cat->'products') p where p->>'id' = v_pid limit 1;
    if v_p is null then raise exception 'produit_introuvable'; end if;
    v_price := round(coalesce((v_p->>'price')::numeric, 0) * 100)::int;
    v_stock := coalesce((v_p->>'stock')::int, 0);
    if v_stock < v_qty then raise exception 'stock_insuffisant'; end if;
    insert into public.order_items (order_id, product_id, name, unit_price_cents, quantity)
      values (v_oid, null, coalesce(v_p->>'name', v_pid), v_price, v_qty);
    v_sub := v_sub + v_price * v_qty;
  end loop;
  if v_promo.id is not null then
    v_disc := least(v_sub, coalesce(v_sub * v_promo.percent_off / 100, v_promo.amount_off_cents));
    update public.promotions set used_count = used_count + 1 where id = v_promo.id;
    insert into public.promotion_usage (promotion_id, user_id, order_id) values (v_promo.id, auth.uid(), v_oid);
  end if;
  select coalesce((value #>> '{}')::int, 0) into v_ship from public.site_content where key = 'shipping_cents';
  v_ship := coalesce(v_ship, 0);
  update public.orders set subtotal_cents = v_sub, discount_cents = v_disc,
    shipping_cents = v_ship, total_cents = v_sub - v_disc + v_ship where id = v_oid;
  return query select v_oid, v_num, v_sub - v_disc + v_ship;
end $function$;
create or replace function public.track_order(p_number text, p_email text)
returns table (number text, status public.order_status, created_at timestamptz, total_cents integer, customer_name text, shipping_address jsonb, items jsonb)
language sql stable security definer set search_path = '' as $$
  select o.number, o.status, o.created_at, o.total_cents, o.customer_name, o.shipping_address,
         coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity))
                   from public.order_items i where i.order_id = o.id), '[]'::jsonb)
  from public.orders o
  where o.number = upper(trim(p_number)) and o.email = lower(trim(p_email));
$$;
create or replace function public.admin_delete_order(p_number text) returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  select id into v_id from public.orders where number = upper(trim(p_number));
  if v_id is null then return; end if;
  delete from public.promotion_usage where order_id = v_id;
  delete from public.returns where order_id = v_id;
  delete from public.order_items where order_id = v_id;
  delete from public.orders where id = v_id;
end $$;
create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  delete from auth.users where id = auth.uid();
end $$;
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data->>'full_name'), ''))
  on conflict (id) do nothing;
  return new;
end $$;
create or replace function public.handle_user_email_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin update public.profiles set email = new.email where id = new.id; return new; end $$;
create or replace function public.grant_owner_admin() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- En production : adresse e-mail du propriétaire (masquée ici)
  if lower(new.email) = current_setting('app.owner_email', true) and new.email_confirmed_at is not null then
    insert into public.admins (user_id) values (new.id) on conflict (user_id) do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_email_change() from public, anon, authenticated;
revoke execute on function public.admin_delete_order(text) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update on auth.users for each row execute function public.handle_user_email_change();
drop trigger if exists on_owner_confirmed on auth.users;
create trigger on_owner_confirmed after insert or update on auth.users for each row execute function public.grant_owner_admin();
drop trigger if exists trg_orders_updated on public.orders;
create trigger trg_orders_updated before update on public.orders for each row execute function public.set_updated_at();
drop trigger if exists trg_products_updated on public.products;
create trigger trg_products_updated before update on public.products for each row execute function public.set_updated_at();
drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists trg_site_content_updated on public.site_content;
create trigger trg_site_content_updated before update on public.site_content for each row execute function public.set_updated_at();

-- ===== Politiques RLS (identiques à la production) =====
create policy addresses_own on public.addresses for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy admins_self on public.admins for select to authenticated using (user_id = auth.uid());
create policy bot_adm on public.bot_messages for select to authenticated using (exists (select 1 from public.admins a where a.user_id = auth.uid()));
create policy bot_del on public.bot_messages for delete to authenticated using (exists (select 1 from public.admins a where a.user_id = auth.uid()));
create policy bot_ins on public.bot_messages for insert to anon, authenticated with check (true);
create policy categories_admin on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy categories_read on public.categories for select to public using (true);
create policy contact_admin on public.contact_messages for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy contact_insert on public.contact_messages for insert to anon, authenticated with check (handled = false);
create policy favorites_own on public.favorites for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy newsletter_admin on public.newsletter_subscribers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy newsletter_insert on public.newsletter_subscribers for insert to anon, authenticated with check (true);
create policy order_items_read on public.order_items for select to authenticated using (public.is_admin() or exists (select 1 from public.orders o where o.id = order_items.order_id and o.user_id = auth.uid()));
create policy orders_admin_update on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy orders_read on public.orders for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy products_admin on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy products_read on public.products for select to public using (active or public.is_admin());
create policy profiles_insert on public.profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy promo_usage_read on public.promotion_usage for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy promotions_admin on public.promotions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy returns_admin_update on public.returns for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy returns_insert on public.returns for insert to authenticated with check (user_id = auth.uid() and status = 'requested' and exists (select 1 from public.orders o where o.id = returns.order_id and o.user_id = auth.uid()));
create policy returns_read on public.returns for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy reviews_admin_update on public.reviews for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy reviews_delete_own on public.reviews for delete to authenticated using (user_id = auth.uid() or public.is_admin());
create policy reviews_insert on public.reviews for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
create policy reviews_read on public.reviews for select to public using (status = 'approved' or user_id = auth.uid() or public.is_admin());
create policy site_content_admin on public.site_content for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy site_content_read on public.site_content for select to public using (true);

-- Storage (état initial : buckets publics, lecture listable par tous, écriture admin)
insert into storage.buckets (id, name, public) values ('products', 'products', true), ('site', 'site', true) on conflict do nothing;
create policy "admin ecrit site" on storage.objects for insert to authenticated with check (bucket_id = any (array['site','products']) and exists (select 1 from public.admins a where a.user_id = auth.uid()));
create policy "admin modifie site" on storage.objects for update to authenticated using (bucket_id = any (array['site','products']) and exists (select 1 from public.admins a where a.user_id = auth.uid()));
create policy "admin supprime site" on storage.objects for delete to authenticated using (bucket_id = any (array['site','products']) and exists (select 1 from public.admins a where a.user_id = auth.uid()));
create policy "lecture publique site" on storage.objects for select to public using (bucket_id = any (array['site','products']));
create policy storage_admin_write on storage.objects for all to authenticated using (bucket_id = any (array['products','site']) and public.is_admin()) with check (bucket_id = any (array['products','site']) and public.is_admin());
create policy storage_public_read on storage.objects for select to public using (bucket_id = any (array['products','site']));
