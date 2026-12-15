-- Paiement Stripe (CONSOL DÉPÔT) : appliqué le 13/12/2026 sur le projet Supabase « Console depot ».
-- Table de correspondance produits du site <-> produits Stripe (37 lignes déjà insérées).
-- Lecture/écriture réservées au service_role : seules les Edge Functions y accèdent.
create table if not exists public.stripe_catalog (
  site_id text primary key,                 -- identifiant du produit dans site_content.products[].id
  name text not null,                       -- nom exact du produit (sert à rapprocher order_items.name)
  price_cents integer not null check (price_cents >= 0),
  stripe_product_id text not null unique,
  stripe_price_id text not null unique,
  created_at timestamptz not null default now()
);
alter table public.stripe_catalog enable row level security;
revoke all on public.stripe_catalog from anon, authenticated;

-- Quand tu ajoutes un produit dans l'admin : crée-le dans Stripe (Catalogue de produits), puis :
-- insert into public.stripe_catalog (site_id, name, price_cents, stripe_product_id, stripe_price_id)
-- values ('mon-id-site', 'Nom exact du produit', 5999, 'prod_xxx', 'price_xxx');
-- (Sans cette ligne la vente fonctionne quand même : le produit est alors créé à la volée dans Stripe au paiement.)
