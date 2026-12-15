-- CONSOL DÉPÔT — Refonte 2026-12 — Correctif de l'étape 3.
-- La contrainte orders_tracking_url_check utilisait une répétition {3,500} refusée par le moteur d'expressions
-- régulières de PostgreSQL (maximum 255). Sans effet tant qu'aucun lien de suivi n'est saisi, mais toute saisie
-- aurait échoué : la contrainte est remplacée par une version valide (https uniquement, 500 caractères maximum).
alter table public.orders drop constraint if exists orders_tracking_url_check;
alter table public.orders add constraint orders_tracking_url_check
  check (tracking_url is null or (tracking_url ~ '^https://[^\s<>"'']+$' and char_length(tracking_url) <= 500));
