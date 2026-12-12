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

## Correctif boutique / mémoire (12 décembre 2026)
Symptôme : sur iPhone, `#/boutique` (filtre « Tout ») affichait « Impossible d'ouvrir cette page ». Cause : la boutique chargeait d'un coup ~37 photos PNG de 0,6 à 1,6 Mo (1600 px) hébergées sur Supabase, soit plusieurs centaines de Mo en mémoire sur le téléphone.
- **Pagination de la boutique** : 12 produits au départ puis bouton « Afficher plus de produits » (+12). La limite revient à 12 quand on change de filtre, de recherche, de tri ou de page.
- **Admin → « Alléger les photos »** (barre d'onglets, à côté d'« Importer ») : convertit les photos produits en WebP 900 px (≈ 20 Ko au lieu de 1,2 Mo), les envoie dans le bucket `products` et met le catalogue à jour. Une sauvegarde `content-sauvegarde.json` est téléchargée avant ; les anciennes photos restent sur Supabase. À lancer une fois, connecté en administrateur, depuis un ordinateur.
- **Recadrage automatique des photos** (`trimRun`) : file d'attente (2 photos à la fois), taille de travail plafonnée (1000 px sur les cartes) et canvas libérés après usage.
- **Bandeau cookies** : l'attribut `hidden` des options était écrasé par `display:grid`, le bandeau s'affichait en plein écran sur mobile et masquait l'en-tête (donc le logo). Il est maintenant compact, options repliées derrière « Personnaliser ».
- **Logo / liens internes** (`assets/boost.js`) : un clic sur un lien qui pointe déjà vers la page affichée (ex. le logo depuis l'accueil) remonte en haut de page au lieu de ne rien faire.
