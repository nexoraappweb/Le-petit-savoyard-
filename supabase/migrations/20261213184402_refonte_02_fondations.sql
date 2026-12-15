-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 2 : fondations techniques (extensions, schéma privé, jeton interne, limitation de débit).

-- Requêtes HTTP depuis la base (déclenchement du worker d'e-mails) et tâches planifiées
create extension if not exists pg_net;
create extension if not exists pg_cron with schema pg_catalog;

-- Schéma privé : jamais exposé par l'API REST (PostgREST n'expose que « public »)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Réglages techniques non secrets
create table if not exists private.settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
revoke all on private.settings from public, anon, authenticated;
insert into private.settings (key, value) values
  ('functions_url', 'https://wrwezdqaaeuhptnlaofq.supabase.co/functions/v1')
on conflict (key) do nothing;

-- Jeton interne (cron -> fonctions Edge), stocké chiffré dans Supabase Vault, jamais exposé au navigateur
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cd_internal_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cd_internal_token',
                                'CONSOL DÉPÔT : jeton interne entre pg_cron et les fonctions Edge');
  end if;
end $$;

create or replace function private.internal_token() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'cd_internal_token' limit 1;
$$;
revoke all on function private.internal_token() from public, anon, authenticated;

-- Vérification du jeton interne par les fonctions Edge (clé service_role uniquement)
create or replace function public.svc_internal_token_ok(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(length(p_token) = 64 and p_token = private.internal_token(), false);
$$;
revoke all on function public.svc_internal_token_ok(text) from public, anon, authenticated;
grant execute on function public.svc_internal_token_ok(text) to service_role;

-- Secrets lisibles uniquement par les fonctions Edge (ex. secret du webhook Stripe de TEST créé depuis l'admin)
create or replace function public.svc_secret_get(p_name text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name !~ '^cd_[a-z0-9_]{3,60}$' then return null; end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1);
end $$;
create or replace function public.svc_secret_set(p_name text, p_value text, p_description text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_name !~ '^cd_[a-z0-9_]{3,60}$' or coalesce(p_value, '') = '' then raise exception 'secret_invalide'; end if;
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then perform vault.create_secret(p_value, p_name, coalesce(p_description, ''));
  else perform vault.update_secret(v_id, p_value, p_name, coalesce(p_description, '')); end if;
end $$;
revoke all on function public.svc_secret_get(text) from public, anon, authenticated;
revoke all on function public.svc_secret_set(text, text, text) from public, anon, authenticated;
grant execute on function public.svc_secret_get(text) to service_role;
grant execute on function public.svc_secret_set(text, text, text) to service_role;

-- ===== Limitation de débit (anti-abus) =====
-- L'adresse IP n'est jamais stockée en clair : seule une empreinte SHA-256 salée est conservée 24 h.
create table if not exists private.rate_hits (
  bucket text not null,
  k text not null,
  at timestamptz not null default now()
);
create index if not exists rate_hits_idx on private.rate_hits (bucket, k, at);
revoke all on private.rate_hits from public, anon, authenticated;

create or replace function private.client_key() returns text
language plpgsql stable security definer set search_path = '' as $$
declare h json; ip text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  if h is null then return null; end if;
  ip := coalesce(nullif(trim(h->>'cf-connecting-ip'), ''), nullif(trim(h->>'x-real-ip'), ''),
                 nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''));
  if ip is null then return null; end if;
  return encode(extensions.digest(ip || '|consol-depot-rl', 'sha256'), 'hex');
end $$;

-- Lève « trop_de_requetes » au-delà de p_max appels dans la fenêtre. Sans IP identifiable : pas de limitation par IP.
create or replace function private.hit(p_bucket text, p_max int, p_window interval, p_key text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text := coalesce(p_key, private.client_key()); v_n int;
begin
  if v_key is null then return; end if;
  insert into private.rate_hits (bucket, k) values (p_bucket, v_key);
  select count(*) into v_n from private.rate_hits r
   where r.bucket = p_bucket and r.k = v_key and r.at > now() - p_window;
  if v_n > p_max then
    raise exception 'trop_de_requetes' using errcode = 'P0001', hint = 'Réessaie dans quelques minutes.';
  end if;
end $$;
revoke all on function private.client_key() from public, anon, authenticated;
revoke all on function private.hit(text, int, interval, text) from public, anon, authenticated;
