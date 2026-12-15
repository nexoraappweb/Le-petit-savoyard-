-- La mesure d'audience ne doit jamais gêner un visiteur : si le compteur anti-abus est atteint,
-- on renonce à enregistrer la vue sans produire d'erreur. Plafond relevé à 5 000 vues par heure.
create or replace function public.track_view(p_chemin text, p_appareil text default null,
                                             p_origine text default null, p_produit text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_app text;
begin
  if p_chemin is null or char_length(p_chemin) > 200 then return; end if;
  begin
    perform private.hit('vue', 5000, interval '1 hour');
  exception when others then return;  -- plafond atteint : on n'enregistre pas, et on ne dérange personne
  end;
  v_app := case when p_appareil in ('mobile', 'tablette', 'ordinateur') then p_appareil else 'ordinateur' end;
  insert into public.page_views (chemin, appareil, origine, produit)
  values (left(p_chemin, 200), v_app, nullif(left(coalesce(p_origine, ''), 120), ''),
          nullif(left(coalesce(p_produit, ''), 80), ''));
exception when others then return;
end $$;

-- Même principe pour l'enregistrement du panier.
create or replace function public.save_cart(p_token uuid, p_items jsonb, p_total_cents integer,
                                            p_email text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_mail text;
begin
  if p_token is null or jsonb_typeof(p_items) is distinct from 'array' then return; end if;
  begin
    perform private.hit('panier', 600, interval '1 hour');
  exception when others then return;
  end;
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
exception when others then return;
end $$;
