-- CONSOL DÉPÔT — Refonte 2026-12 — Étape 1 : sauvegarde vérifiable avant toute modification.
-- Copie des tables touchées par la refonte dans un schéma NON exposé par l'API (aucun droit pour anon/authenticated).
-- Retour arrière : voir docs/DEPLOIEMENT.md (section « Retour arrière »).
-- À supprimer après validation de la mise en production : drop schema backup_20261213 cascade;

create schema if not exists backup_20261213;
revoke all on schema backup_20261213 from public, anon, authenticated;

create table if not exists backup_20261213.site_content    as table public.site_content;
create table if not exists backup_20261213.orders          as table public.orders;
create table if not exists backup_20261213.order_items     as table public.order_items;
create table if not exists backup_20261213.promotions      as table public.promotions;
create table if not exists backup_20261213.promotion_usage as table public.promotion_usage;
create table if not exists backup_20261213.stripe_catalog  as table public.stripe_catalog;
create table if not exists backup_20261213.reviews         as table public.reviews;
create table if not exists backup_20261213.admins          as table public.admins;

-- Définitions des fonctions, politiques RLS, droits et buckets au moment de la sauvegarde
create table if not exists backup_20261213.fonctions as
  select p.proname as nom, pg_get_function_identity_arguments(p.oid) as arguments, pg_get_functiondef(p.oid) as definition,
         p.proacl::text as droits
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public';
create table if not exists backup_20261213.politiques as
  select schemaname, tablename, policyname, permissive, roles::text as roles, cmd, qual, with_check
  from pg_policies where schemaname in ('public', 'storage');
create table if not exists backup_20261213.droits_tables as
  select table_name, grantee, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated');
create table if not exists backup_20261213.buckets as
  select id, name, public, file_size_limit, allowed_mime_types from storage.buckets;

revoke all on all tables in schema backup_20261213 from public, anon, authenticated;

comment on schema backup_20261213 is 'Sauvegarde avant refonte CONSOL DÉPÔT (13/12/2026). Non exposé par l''API. Supprimer après validation.';
