# CONSOL DÉPÔT — boutique PlayStation (phase 1)

Reconstruction depuis un dossier vierge ; `index_18.html` n'a servi que de référence fonctionnelle. Données, produits et prix sont **fictifs (mode démonstration)**.

## Stack et pourquoi
Générateur statique Node (zéro dépendance) : chaque page (accueil, boutique, catégories, fiches produits) est **pré-rendue en HTML** avec titre, description, canonical, Open Graph et JSON-LD (Product, Offer, BreadcrumbList), donc lisible par Google sans JavaScript, avec de vraies URLs (`/produit/nom/`). Le JS (panier démo, recherche, tri) ne fait qu'enrichir. Hébergement : GitHub Pages ou tout hébergeur statique.

## Structure
- `src/data/` : données (remplaçables par Supabase via une couche de services en phase 2)
- `src/styles/`, `src/scripts/` : design tokens et comportements
- `scripts/build.mjs` (génération), `serve.mjs` (aperçu local), `check.mjs` (liens)
- `dist/` : site généré (à déployer)

## Commandes
`npm run build` · `npm start` (http://localhost:4173) · `npm run check`

## Déploiement GitHub Pages
`BASE_PATH=/nom-du-depot SITE_URL=https://pseudo.github.io npm run build`, puis publier `dist/`. Production : `INDEXABLE=1` (sinon noindex + robots.txt `Disallow`, volontaire tant que le contenu est fictif).

## Restant à construire
Phase 2 : panier complet, promotions, compte et suivi (démo). Phase 3 : administration. Phase 4 : pages légales, guides, images WebP/AVIF. Phase 5 : tests navigateur. Puis Supabase/Stripe.
