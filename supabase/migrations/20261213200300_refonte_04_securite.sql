-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 4 : durcissement des droits, RLS, Storage et anti-abus.
-- Compatible avec le site actuellement en ligne (vérifié : le front n'écrit que dans site_content [admin], profiles,
-- orders.update [admin], bot_messages, et passe par les fonctions create_order / track_order / admin_delete_order).

-- ===== 1. Droits de table : retirer ce que l'API n'utilise jamais =====
do $$
declare t text;
begin
  foreach t in array array['addresses','admins','categories','contact_messages','favorites','newsletter_subscribers',
                           'order_items','orders','products','profiles','promotion_usage','promotions','returns',
                           'reviews','site_content','stripe_catalog','bot_messages','stripe_events','email_outbox']
  loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Le visiteur anonyme n'écrit jamais directement dans ces tables (tout passe par des fonctions contrôlées)
revoke insert, update, delete on public.admins, public.site_content, public.orders, public.order_items,
  public.promotions, public.promotion_usage, public.stripe_catalog, public.categories, public.products,
  public.reviews, public.returns, public.addresses, public.favorites, public.profiles from anon;
-- Un compte connecté ne peut jamais écrire dans admins / promotion_usage / order_items / stripe_catalog
revoke insert, update, delete on public.admins, public.promotion_usage, public.order_items, public.stripe_catalog from authenticated;
-- Commandes : seule la mise à jour (réservée aux admins par la politique orders_admin_update) reste possible
revoke insert, delete on public.orders from authenticated;

-- ===== 2. Fonctions de déclenchement : jamais appelables par l'API =====
revoke execute on function public.grant_owner_admin() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_email_change() from public, anon, authenticated;
revoke execute on function public.admin_delete_order(text) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;

-- ===== 3. site_content : le public ne lit que le contenu publié et les réglages publics =====
drop policy if exists site_content_read on public.site_content;
create policy site_content_read on public.site_content for select to public
  using (key in ('content', 'settings'));

-- ===== 4. Storage : types de fichiers et tailles autorisés, liste des fichiers réservée aux admins =====
update storage.buckets
   set file_size_limit = 52428800,  -- 50 Mo
       allowed_mime_types = array['image/png','image/jpeg','image/webp','image/avif','image/gif','video/mp4','video/webm']
 where id in ('site', 'products');
-- Les fichiers restent servis publiquement par leur URL publique (bucket public) ; seule l'énumération via l'API est restreinte.
drop policy if exists "lecture publique site" on storage.objects;
drop policy if exists storage_public_read on storage.objects;
create policy storage_admin_list on storage.objects for select to authenticated
  using (bucket_id in ('products', 'site') and public.is_admin());
-- Doublons des politiques d'écriture (équivalentes à storage_admin_write) supprimés
drop policy if exists "admin ecrit site" on storage.objects;
drop policy if exists "admin modifie site" on storage.objects;
drop policy if exists "admin supprime site" on storage.objects;

-- ===== 5. Anti-abus sur les formulaires publics =====
create or replace function private.tg_rate_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.hit('contact', 5, interval '1 hour');
  perform private.hit('contact_jour', 20, interval '1 day');
  new.handled := false;
  return new;
end $$;
drop trigger if exists trg_rate_contact on public.contact_messages;
create trigger trg_rate_contact before insert on public.contact_messages
  for each row execute function private.tg_rate_contact();

create or replace function private.tg_rate_newsletter() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.hit('newsletter', 5, interval '1 hour');
  new.email := lower(trim(new.email));
  if new.email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalide'; end if;
  return new;
end $$;
drop trigger if exists trg_rate_newsletter on public.newsletter_subscribers;
create trigger trg_rate_newsletter before insert on public.newsletter_subscribers
  for each row execute function private.tg_rate_newsletter();

create or replace function private.tg_rate_bot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.hit('bot', 60, interval '1 hour');
  return new;
end $$;
drop trigger if exists trg_rate_bot on public.bot_messages;
create trigger trg_rate_bot before insert on public.bot_messages
  for each row execute function private.tg_rate_bot();

-- ===== 6. Avis : uniquement après un achat payé, publiés après modération =====
create or replace function private.tg_review_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_order uuid; v_name text;
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if new.site_id is null or new.site_id !~ '^[A-Za-z0-9._-]{1,80}$' then raise exception 'produit_requis'; end if;
  perform private.hit('avis', 10, interval '1 day', auth.uid()::text);
  select o.id into v_order
    from public.orders o join public.order_items i on i.order_id = o.id
   where o.user_id = auth.uid() and not o.is_test and o.payment_status in ('paid', 'partially_refunded')
     and i.site_id = new.site_id
   order by o.created_at desc limit 1;
  if v_order is null then raise exception 'achat_requis'; end if;
  select nullif(trim(p.full_name), '') into v_name from public.profiles p where p.id = auth.uid();
  new.user_id := auth.uid();
  new.status := 'pending';
  new.order_id := v_order;
  new.verified := true;
  new.moderated_at := null;
  -- Prénom + initiale du nom uniquement (minimisation des données)
  new.author_name := case when v_name is null then 'Client vérifié'
                          else split_part(v_name, ' ', 1) || coalesce(' ' || nullif(left(split_part(v_name, ' ', 2), 1), '') || '.', '') end;
  return new;
end $$;
drop trigger if exists trg_review_guard on public.reviews;
create trigger trg_review_guard before insert on public.reviews
  for each row execute function private.tg_review_guard();
-- Colonnes : le client ne choisit que le produit, la note et le texte ; l'identifiant utilisateur n'est jamais lisible
revoke insert on public.reviews from authenticated;
grant insert (site_id, rating, title, body) on public.reviews to authenticated;
revoke select on public.reviews from anon, authenticated;
grant select (id, site_id, rating, title, body, author_name, verified, status, created_at) on public.reviews to anon, authenticated;
