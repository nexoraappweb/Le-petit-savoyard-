# CONSOL DÉPÔT — boutique PlayStation (phase 1)

Reconstruction depuis un dossier vierge ; `index_18.html` n'a servi que de référence fonctionnelle. Données, produits et prix sont **fictifs (mode démonstration)**.

## Stack et pourquoi
Générateur statique Node (zéro dépendance) : chaque page (accueil, boutique, catégories, fiches produits) est **pré-rendue en HTML** avec titre, description, canonical, Open Graph et JSON-LD (Product, Offer, BreadcrumbList), donc lisible par Google sans JavaScript, avec de vraies URLs (`/produit/nom/`). Le JS (panier démo, recherche, tri) ne fait qu'enrichir. Hébergement : GitHub Pages ou tout hébergeur statique.

## Structure
- `src/data/` : données (remplaçables par Supabase via une couche de services en phase 2)
- `src/styles/`, `src/scripts/` : design tokens et comportements
- `scripts/build.mjs` (génération), `serve.mjs` (aperçu local), `check.mjs` (liens)
- `dist/` : dossier temporaire de génération (recréé par `npm run build`)

## Commandes
`npm run build` · `npm start` (http://localhost:4173) · `npm run check`

## Déploiement GitHub Pages
Le site doit avoir un `index.html` **à la racine du dépôt**, sinon GitHub affiche ce README à la place.
`npm run deploy` génère le site (chemin `/Le-petit-savoyard-`, adresse `https://nexoraappweb.github.io`) et le copie à la racine. Les fichiers générés sont déjà inclus : il suffit de pousser le dépôt.
Si le nom du dépôt ou du compte change : `BASE_PATH=/nouveau-nom SITE_URL=https://compte.github.io npm run deploy`.
Réglage GitHub : Settings > Pages > Source = *Deploy from a branch*, branche `main`, dossier `/ (root)`.
Production : ajouter `INDEXABLE=1` (sinon noindex + robots.txt `Disallow`, volontaire tant que le contenu est fictif).

## Restant à construire
Phase 2 : panier complet, promotions, compte et suivi (démo). Phase 3 : administration. Phase 4 : pages légales, guides, images WebP/AVIF. Phase 5 : tests navigateur. Puis Supabase/Stripe.
