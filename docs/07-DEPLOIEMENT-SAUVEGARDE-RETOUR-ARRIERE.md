# Déploiement, configuration, sauvegarde et retour arrière

Projet Supabase : « Console depot » (référence `wrwezdqaaeuhptnlaofq`, région eu-west-1).
Site : GitHub Pages, dépôt `nexoraappweb/Le-petit-savoyard-`, adresse actuelle https://consoledepot.fr/.

## 1. État au 14/12/2026

| Étape (fichier `supabase/migrations/`) | Contenu | Production |
|---|---|---|
| `20261213184341_refonte_01_sauvegarde` | copie des tables sensibles, fonctions, politiques, droits et buckets dans le schéma `backup_20261213` | **appliquée** le 13/12 |
| `20261213184402_refonte_02_fondations` | extensions pg_net/pg_cron, schéma `private`, jeton interne dans le coffre-fort, outils anti-abus | **appliquée** |
| `20261213184440_refonte_03_commandes` | colonnes de commandes (jeton, test, transporteur, remboursements…), tables `stripe_events` et `email_outbox`, colonnes d’avis | **appliquée** |
| `20261213200300_refonte_04_securite` | retrait des droits trop larges, lecture publique limitée, stockage (listing, taille, types), limites anti-abus, garde des avis | en attente d’accord |
| `20261213200350_refonte_03b_correctif_url_suivi` | corrige le contrôle du lien de suivi transporteur ajouté par l’étape 3 | en attente d’accord |
| `20261213200400_refonte_05_fonctions` | `place_order`, `order_status_public`, suivi limité, fonctions de paiement serveur, e-mails, stock, remboursements, litiges, fonctions d’administration | en attente d’accord |
| `20261213200500_refonte_06_planification_reglages` | tâches planifiées (e-mails chaque minute, maintenance horaire), réglages initiaux (`settings`) | en attente d’accord |
| `20261213200600_refonte_07_contenus` | sauvegarde du contenu puis retrait des textes de démonstration ; date de fin réelle du code CONSOL10 (31/12/2026 23:59, heure de Paris) | en attente d’accord |
| `20261214090000_refonte_08_retractation` | rétractation en ligne : table `withdrawals`, fonction `request_withdrawal`, e-mail d’accusé de réception ; mention dans les CGV, la politique de retour et la FAQ (après sauvegarde du contenu) | en attente d’accord |

| Fonction Edge (`supabase/functions/`) | JWT | Production |
|---|---|---|
| `create-checkout` | requis | version 6 d’origine en service — nouvelle version à déployer |
| `stripe-webhook` | non requis | version 3 d’origine en service — nouvelle version à déployer |
| `email-worker` | non requis (protégée par jeton interne) | à créer |
| `admin-tools` | requis (+ administrateur) | à créer |

Chaque étape garde le site actuellement en ligne fonctionnel (tests T25/T25b : ancien `create_order` et ancien suivi ;
la nouvelle `create-checkout` accepte encore les appels de l’ancien site pour les commandes de moins de 2 h).

## 2. Ordre de mise en production

1. Étapes 4, 3b, 5, 6, 7, 8 (dans cet ordre, une par une, avec contrôle après chacune).
2. Tests SQL en production : exécuter `supabase/tests/refonte_tests.sql` — il se termine par une erreur volontaire
   « RAPPORT_TESTS … » qui annule tout ce qu’il a créé et affiche le rapport (attendu : 43/43).
3. Déployer `email-worker` et `admin-tools`, puis `create-checkout`.
4. Vérifier que `STRIPE_WEBHOOK_SECRET` est défini (console → Tableau de bord), puis déployer `stripe-webhook`.
   Si le secret manquait : le webhook refuse les événements (Stripe les renvoie pendant 3 jours) — à saisir aussitôt.
5. Publier les fichiers du site sur GitHub (voir § 4).
6. Saisir les secrets e-mail et la clé Stripe de test, créer le webhook de test depuis la console, faire le paiement test.

Sans outil particulier : Supabase → SQL Editor, coller chaque fichier dans l’ordre ci-dessus et l’exécuter.
Avec la Supabase CLI : les migrations antérieures du projet (11 et 12/12/2026) ne sont pas dans le dépôt, donc faire
d’abord `supabase link --project-ref wrwezdqaaeuhptnlaofq` puis `supabase db pull` avant tout `supabase db push`
(les étapes 1 à 3 portent les numéros déjà enregistrés en production et ne sont pas rejouées). Fonctions :
`supabase functions deploy create-checkout`, `… admin-tools`, `… email-worker --no-verify-jwt`,
`… stripe-webhook --no-verify-jwt`.

## 3. Configuration

- **Secrets des fonctions** (Supabase → Edge Functions → Secrets) : liste et rôle dans `02-SECURITE.md`.
  `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` sont fournis automatiquement par Supabase.
- **Réglages du site** (`site_content` clé `settings`, modifiables dans la console → Réglages) : adresse du site,
  moyens de paiement affichés, identité de l’entreprise (pré-remplie avec les informations affichées aujourd’hui et
  marquée « non vérifiée »), e-mail des alertes. L’étape 6 crée ces réglages s’ils n’existent pas.
- **Navigateur** : `assets/config.js` contient l’adresse Supabase, la clé publique `anon` (vérifié : rôle `anon`) et des
  réglages d’affichage ; aucune clé secrète.
- **Page d’accueil** : modifier `index.src.html` et les fichiers `assets/js/legacy/`, `assets/css/legacy-*.css`, puis
  `node tools/inline-legacy.mjs index.src.html index.html` (fait automatiquement par l’action GitHub).

## 4. Publication du site (GitHub Pages)

1. Remplacer le contenu du dépôt par le dossier livré (garder l’historique Git : il sert de retour arrière).
2. Paramètres → Pages → Source : « GitHub Actions ». L’action `.github/workflows/pages.yml` :
   assemble `index.html`, régénère les pages SEO depuis Supabase avec l’adresse réelle du site, vérifie qu’aucune adresse
   de remplacement ne subsiste, publie uniquement les fichiers du site (ni `docs/` ni `supabase/`). Elle tourne à chaque
   envoi et chaque nuit (catalogue à jour dans les moteurs de recherche).
3. Domaine personnalisé : Paramètres → Pages → Custom domain, puis « Enforce HTTPS ». Mettre à jour Réglages → Adresse du
   site, le secret `SITE_ORIGINS` et les URL d’authentification Supabase.

Sans action GitHub (source « Deploy from a branch ») : le site fonctionne tel que livré ; les pages SEO sont celles
générées le 13/12/2026 avec l’adresse github.io (à régénérer à la main : `node tools/build-seo.mjs --site-url …`).

## 5. Sauvegardes existantes

- Schéma `backup_20261213` (non exposé par l’API) : `site_content` (2 lignes), `orders` (7), `order_items` (7),
  `promotions` (1), `promotion_usage`, `stripe_catalog`, `reviews`, `admins`, définitions et droits des 10 fonctions,
  37 politiques RLS, 212 droits de tables, réglages des 2 buckets.
- `site_content` clés `backup-2026-12-13-avant-contenus` et `backup-2026-12-14-avant-retractation` : contenu juste avant
  les étapes 7 et 8.
- Historique Git du dépôt (site avant refonte) ; code des fonctions d’origine : `supabase/retour-arriere/fonctions-avant-refonte/`.
- Sauvegardes automatiques Supabase selon ton offre (vérifier : Database → Backups).

## 6. Retour arrière

| Élément | Action | Testé |
|---|---|---|
| Site | revenir au commit précédent sur GitHub (ou renvoyer l’ancien dossier) | — |
| Fonctions | redéployer `supabase/retour-arriere/fonctions-avant-refonte/create-checkout` (JWT requis) et `…/stripe-webhook` (JWT non requis) ; `email-worker` et `admin-tools` peuvent rester ou être supprimées | — |
| Base | exécuter `supabase/retour-arriere/retour_arriere_base.sql` (transaction unique) | **oui** : état d’origine retrouvé à l’identique, ancien parcours de commande fonctionnel (`preuves/test-retour-arriere.txt`) |
| Textes du site | facultatif : section 7 du même fichier (perd les modifications faites depuis) | — |

Le retour arrière conserve les commandes, paiements et colonnes créés depuis : aucune donnée client n’est perdue.
Après 2 à 4 semaines sans incident, supprimer `backup_20261213` et la clé `backup-…` (elles contiennent des données
de commandes).
