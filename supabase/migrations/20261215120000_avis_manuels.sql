-- Avis ajoutés à la main depuis la console d'administration
-- À exécuter une seule fois : Supabase -> SQL Editor -> coller -> Run. Ne touche à aucun avis existant.

-- 1. Un avis ajouté à la main n'a pas de compte client derrière lui
alter table public.reviews alter column user_id drop not null;

-- 2. Où l'avis s'affiche : product = ce produit seulement, others = tous les autres produits, both = partout
alter table public.reviews add column if not exists scope text not null default 'product';
alter table public.reviews drop constraint if exists reviews_scope_check;
alter table public.reviews add constraint reviews_scope_check check (scope in ('product', 'others', 'both'));
alter table public.reviews add column if not exists is_manual boolean not null default false;

-- La boutique (visiteurs) doit pouvoir lire ces deux colonnes, comme les autres colonnes publiques
grant select (scope, is_manual) on public.reviews to anon, authenticated;

-- 3. Le garde-fou « achat requis » reste identique pour les clients ; seule la fonction admin ci-dessous le passe
create or replace function private.tg_review_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_order uuid; v_name text;
begin
  if current_setting('cd.avis_manuel', true) = 'on' then return new; end if;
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

-- 4. Création d'un avis par l'administrateur (publié tout de suite, jamais « achat vérifié »)
create or replace function public.admin_review_create(
  p_site_id text, p_scope text, p_rating integer, p_title text, p_body text, p_author text, p_date timestamptz default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'acces_refuse'; end if;
  if p_site_id is null or p_site_id !~ '^[A-Za-z0-9._-]{1,80}$' then raise exception 'produit_invalide'; end if;
  if p_scope is null or p_scope not in ('product', 'others', 'both') then raise exception 'portee_invalide'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'note_invalide'; end if;
  if coalesce(trim(p_body), '') = '' or char_length(p_body) > 2000 then raise exception 'texte_invalide'; end if;
  if p_title is not null and char_length(p_title) > 120 then raise exception 'titre_trop_long'; end if;
  if coalesce(trim(p_author), '') = '' or char_length(p_author) > 60 then raise exception 'nom_invalide'; end if;
  perform set_config('cd.avis_manuel', 'on', true);
  insert into public.reviews (site_id, scope, is_manual, rating, title, body, author_name, verified, status, moderated_at, created_at, user_id)
  values (p_site_id, p_scope, true, p_rating, nullif(trim(p_title), ''), trim(p_body), trim(p_author), false, 'approved', now(), coalesce(p_date, now()), null)
  returning id into v_id;
  perform set_config('cd.avis_manuel', 'off', true);
  return v_id;
end $$;
revoke all on function public.admin_review_create(text, text, integer, text, text, text, timestamptz) from public, anon;
grant execute on function public.admin_review_create(text, text, integer, text, text, text, timestamptz) to authenticated;
