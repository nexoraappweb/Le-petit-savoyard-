> Archive : notes du site avant la refonte du 13/12/2026 (certaines informations sont dépassées : PayPal, paiement simulé, `VOTRE-DOMAINE.fr`). Voir `../README.md` et `01-RAPPORT-DE-LIVRAISON.md`.

# CONSOL DÉPÔT : site statique (index.html)

Un seul fichier. Publier `index.html` (et `content.json` s'il existe) à la racine de l'hébergeur.

## Images
Aucune image n'est dans ce dossier. Les photos produits et les fonds sont importés dans l'administration (onglet Images) et enregistrés **uniquement dans le navigateur qui les a importés**. Pour qu'elles s'affichent partout : exporter le contenu depuis l'administration, nommer le fichier `content.json`, le placer à côté de `index.html`.

## Carrousels
L'animation au défilement n'est plus pilotée que par une seule boucle (l'ancienne `fx()` est désactivée).

## Surcouche boost
`assets/boost.css` + `assets/boost.js` : animations au défilement, fiche produit, panier, réassurance, SEO dynamique par page. Remplacer `VOTRE-DOMAINE.fr` par ton vrai domaine (index.html, sitemap.xml, robots.txt).

## Paiements
Logos dans `assets/pay/` : PayPal, Apple Pay, Visa et Mastercard (marques vectorielles, couleurs de marque) et `cb.svg`. **`cb.svg` est un pictogramme générique, pas le logo officiel CB** : remplace-le par le fichier officiel du GIE Cartes Bancaires en gardant le nom. Détails dans `assets/pay/LISEZ-MOI.txt`.
Quand Stripe est branché et testé, passe `PAY_LIVE` à `true` dans `assets/config.js` : le texte devient « Paiement sécurisé » et le bouton final « Commander avec obligation de paiement ». Ne le fais pas avant : aujourd'hui la commande est enregistrée sans paiement réel.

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

## Pages légales (12 décembre 2026)
CGV, Confidentialité, Mentions légales, Livraison (affichée « Politique d’expédition ») et Retours (affichée « Politique de remboursement ») sont réécrites dans `DEF.texts` (`index.html`) avec l’adresse du siège, le SIRET et l’e-mail de contact.
- **Format** : `## Titre` = intertitre, `- ` = puces, `**gras**` = gras, les adresses e-mail deviennent des liens. Les textes se modifient dans l’admin, onglet Textes.
- **Correctif** : les anciens textes contenaient des « \n » littéraux, donc toute la page s’affichait en un seul bloc. Les textes enregistrés dans ce format (admin ou Supabase) sont remplacés automatiquement au chargement par les nouveaux.
- **À renseigner avant la mise en ligne** (repérables aux crochets) : forme juridique, TVA intracommunautaire, hébergeur (Mentions légales) ; le capital (150 000 €) est renseigné ; médiateur de la consommation (CGV, article 10).
- **À vérifier avant d’activer le paiement** : bouton final « Commander avec obligation de paiement » (aujourd’hui « Simuler le paiement »), case à cocher d’acceptation des CGV, retrait ou hébergement local de Google Fonts.

## Livraison Europe, case CGV, retours à notre charge (12 décembre 2026)
- **Pays de livraison** : l'étape Livraison du panier a un menu « Pays » (France par défaut + 26 pays de l'Union européenne ; liste `PAYS` dans `index.html`). Le pays est envoyé à `create_order` dans `p_shipping.pays`, relu dans l'espace client, le suivi et l'admin (liste des commandes). Non testé contre la vraie base : si `create_order` rejette une clé inconnue dans `p_shipping`, retire `pays` et `cgv_acceptees` de l'appel dans `placeOrder`.
- **Case CGV obligatoire** : à l'étape Paiement, la commande est refusée tant que la case « J'ai lu et j'accepte les conditions générales de vente » n'est pas cochée. Les liens s'ouvrent dans un nouvel onglet (sinon le panier se vide). La preuve d'acceptation (version `2026-12-12` + horodatage) est jointe à `p_shipping.cgv_acceptees`.
- **Textes** : CGV (art. 2, 5, 6, 7, 8, 14), Livraison et Retours mis à jour : France métropolitaine + Corse et UE, frais de retour à notre charge (étiquette prépayée ou remboursement d'un envoi standard), loi du pays de résidence du client UE. Les anciennes versions sont migrées automatiquement si elles étaient enregistrées telles quelles ; un texte modifié à la main dans l'admin n'est jamais écrasé.
- **À renseigner** : médiateur de la consommation (CGV art. 10), forme juridique/capital/TVA/hébergeur (Mentions légales).
- **À traiter avant la mise en ligne** : bouton de rétractation en ligne (obligatoire en France depuis le 19 juin 2026, ordonnance n° 2026-2), Stripe/PayPal à citer dans la politique de confidentialité.

## Délais de livraison (12 décembre 2026)
- **France** : 48 à 72 h ouvrables. **Italie, Espagne, Portugal, Belgique, Luxembourg, Allemagne** : 3 à 5 jours ouvrables. **Autres pays de l’UE** : 5 à 7 jours ouvrables.
- Les annonces « 48 à 72 h » sont maintenant précisées « en France » partout (métas, accueil, FAQ, fiches produits, réassurance, bandeaux, pack personnalisé, CGV art. 7, page Livraison, assistant `assets/bot.js`).
- Le suivi de commande calcule la fenêtre « Livraison estimée », le badge et les dates « Prévu » selon le **pays de la commande**, en jours ouvrables (lundi-vendredi) : voir `DLV` et `ABD` dans `index.html`.
- Pour changer les pays du groupe « 3 à 5 jours » : modifier `PAYS_35` (suivi de commande) **et** les textes qui les nomment (FAQ, CGV art. 7, page Livraison, assistant).
- Les anciens textes déjà enregistrés (admin / Supabase) qui contiennent l’ancienne annonce sont corrigés au chargement (`DLM`/`DLX`) ; un texte réécrit à la main sans ces phrases n’est pas touché.

## Capital, pied de page, menu déroulant et FAQ (12 décembre 2026)
- **Capital social : 150 000 €** : affiché dans les Mentions légales (ligne « Capital social ») et dans le bandeau légal du pied de page (constante `LG` dans `footer()` de `index.html`). Les textes déjà enregistrés (admin / Supabase) sont mis à jour automatiquement au chargement. **Reste à renseigner : la forme juridique** (SAS, SARL…), ligne « Forme juridique » des Mentions légales, puis à ajouter dans `LG` si tu veux l’afficher en pied de page.
- **Pied de page** : 4 colonnes (marque, Boutique, Aide client, Mon compte) + colonne Contact (e-mail, adresse du siège ; téléphone et horaires s’ils sont renseignés dans l’admin, onglet Contact), moyens de paiement, bandeau légal (société, capital, SIRET, siège), liens légaux et mention Sony. Sur mobile, les colonnes sont repliables ; dès 700 px elles restent ouvertes. Les logos de paiement sont toujours injectés par `assets/boost.js` avant le bandeau légal (classe `.fz`).
- **Menu déroulant** (burger) : recherche, trois rubriques (Acheter, Mon espace, Aide et informations) avec icônes, sous-menu Boutique repliable (état mémorisé), pastille « Offre » et compteur du panier, boutons Se connecter / Créer un compte et e-mail de contact en bas. Les rubriques « Acheter » suivent la liste « Menu liste » de l’admin ; « Mon espace » et « Aide » sont fixes. Accessibilité : focus sur le bouton de fermeture à l’ouverture, retour au burger à la fermeture, page masquée aux lecteurs d’écran tant que le menu est ouvert, Échap pour fermer.
- **Page FAQ dédiée** : `#/faq` (même contenu que la FAQ de l’accueil, modifiable dans l’admin, onglet Contenu). Liée depuis le menu et le pied de page.
- Le style est dans `assets/polish.css` (sections « Menu déroulant professionnel » et « Pied de page professionnel »).

## Panier et espace client (12 décembre 2026)
- **Panier vide** (`emptyCart` dans `index.html`) : illustration animée, code CONSOL10 à copier avec compte à rebours (seulement si l'offre est en cours), boutons Boutique / Offres, réassurance, « bons plans » (les 4 plus fortes remises en stock) avec ajout en un clic qui bascule directement sur le panier rempli, raccourcis par catégorie. Le texte admin « Panier vide » sert de sous-titre ; l'ancienne valeur par défaut est remplacée automatiquement.
- **Panier rempli** : en-tête avec nombre d'articles, bandeau promo (bouton « Appliquer mon code » en un clic, puis confirmation du montant déduit), prix barré et pastille de remise par ligne, prix unitaire, plafond de quantité au stock, avertissement de stock limité, « Complète ton setup » (accessoires du catalogue absents du panier), barre fixe Total + bouton sur mobile (étapes Panier et Livraison), libellés « Valider mon panier » / « Continuer vers le paiement », barre de progression animée. Les lignes ne s'animent qu'à l'arrivée sur la page, pas à chaque clic sur +/−. Le libellé de l'étape Paiement n'a pas changé.
- **`#/compte`** (`compte2`) : salutation selon l'heure, raccourcis (boutique, panier avec compteur, suivi, offres ou aide), carte compte (connecté ou invitation à créer un compte, lue via `CLOUD.sb.auth.getSession()`), commandes séparées En cours / Historique, bouton « Commander à nouveau » (rapproche les articles par nom dans le catalogue), recommandations, jauge de complétion du profil, avantage CONSOL10 affiché uniquement tant que l'offre est en cours.
- **`mon-compte.html`** (page ouverte par l'icône du compte de l'en-tête) : en-tête avec avatar et prénom, raccourcis, sections en cartes, e-mail et mot de passe repliés dans « Connexion et sécurité », état vide des commandes avec bouton vers la boutique, suppression du compte isolée en bas. Tous les `id` utilisés par `assets/auth.js` sont conservés.
- Styles : fin de `assets/polish.css` (v=7) et `assets/auth.css` (v=3). Animations désactivées avec `prefers-reduced-motion`.
- Non testé dans un navigateur ni contre Supabase : syntaxe de tous les scripts vérifiée, et fonctions panier / compte exécutées avec des données factices.

## Paiement Stripe : carte bancaire, Apple Pay, PayPal (13 décembre 2026)
Le paiement passe par **Stripe Checkout** (page hébergée par Stripe : le site ne voit jamais les données bancaires).
- **Parcours** : étape Paiement → `create_order` (Supabase) enregistre la commande et calcule les montants → Edge Function `create-checkout` crée la session Stripe à partir de la commande en base (le navigateur n'envoie que l'id) → redirection vers Stripe → retour sur `#/suivi/NY-xxxxxx?paiement=ok` (ou `#/panier?paiement=annule`, le panier est restauré).
- **Confirmation** : Stripe appelle l'Edge Function `stripe-webhook` qui relit la session chez Stripe, vérifie le montant puis passe `orders.payment_status` à `paid` (le suivi en direct se met à jour). Session expirée ou échec : commande `cancelled` / `failed`. Remboursement complet : `refunded`.
- **Produits Stripe** : les 37 produits du catalogue (prix TTC en euros, photos) sont créés dans Stripe ; la table `stripe_catalog` (voir `supabase-stripe.sql`) fait le lien avec les produits du site. Un produit absent de cette table est quand même vendable (créé à la volée dans Stripe).
- **Moyens de paiement** : carte (CB, Visa, Mastercard) et Apple Pay sont actifs. **PayPal est tenté automatiquement** et apparaîtra dès qu'il sera activé dans Stripe (Paramètres → Moyens de paiement → PayPal) ; sinon Stripe l'ignore sans erreur.
- **Secrets Supabase** (Edge Functions → Secrets) : `STRIPE_SECRET_KEY` (obligatoire). `STRIPE_WEBHOOK_SECRET` (optionnel, signature du webhook : `whsec_…` du point de terminaison « CONSOL DEPOT » dans Stripe → Développeurs → Webhooks). `SITE_ORIGINS` si le site change de domaine (par défaut `https://nexoraappweb.github.io`, plusieurs origines séparées par des virgules).
- **Interrupteur** : `PAY_LIVE` dans `assets/config.js` (`false` = ancienne commande simulée).
- Code : `supabase/functions/create-checkout/index.ts` et `supabase/functions/stripe-webhook/index.ts`.
- **Limites actuelles** : le stock n'est pas décrémenté à la commande ; le code CONSOL10 est compté dès la création de la commande, même si le paiement n'aboutit pas ; les commandes en attente de paiement apparaissent comme « Commande confirmée » dans le suivi et l'admin tant que le paiement n'est pas fait.
