# CONSOL DÉPÔT : site statique (index.html)

Un seul fichier. Publier `index.html` (et `content.json` s'il existe) à la racine de l'hébergeur.

## Images
Aucune image n'est dans ce dossier. Les photos produits et les fonds sont importés dans l'administration (onglet Images) et enregistrés **uniquement dans le navigateur qui les a importés**. Pour qu'elles s'affichent partout : exporter le contenu depuis l'administration, nommer le fichier `content.json`, le placer à côté de `index.html`.

## Carrousels
L'animation au défilement n'est plus pilotée que par une seule boucle (l'ancienne `fx()` est désactivée).

## Surcouche boost
`assets/boost.css` + `assets/boost.js` : animations au défilement, fiche produit, panier, réassurance, SEO dynamique par page. Remplacer `VOTRE-DOMAINE.fr` par ton vrai domaine (index.html, sitemap.xml, robots.txt).

## Paiements
Logos dans `assets/pay/` (cb.svg, paypal.svg, applepay.svg) : remplace-les par les fichiers officiels en gardant les noms. Quand Stripe est branché, passe `PAY_LIVE` à `true` en haut de `assets/boost.js`, puis retire « Paiement simulé » dans les textes de l'admin.

## Suivi des commandes en direct
Le changement de statut (admin) arrive en direct dans l'espace client (`#/compte`, `#/suivi/...`) et dans `mon-compte.html` grâce au temps réel Supabase (table `orders` ajoutée à la publication `supabase_realtime`). Un sondage de secours toutes les 20 s reste actif.

## Correctifs d'affichage (décembre 2026)
- `assets/polish.css` est chargé en dernier : il regroupe les corrections d'affichage (titre d'accueil, carrousels, FAQ, page Offres mobile, boutique).
- `assets/boost.js` applique la typographie française (espaces insécables avant « : ; ! ? % »), centre les soulignements de titres centrés et ne découpe plus les espaces insécables du titre d'accueil.
- La réponse de la FAQ utilise désormais la classe `.xans` (elle partageait `.xa` avec l'alerte « Stock presque vide » des fiches produits).
