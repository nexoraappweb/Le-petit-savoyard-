# CONSOL DÉPÔT — Rapport de livraison de la refonte (décembre 2026)

Référence : « Dossier d’audit et de refonte CONSOL DÉPÔT » V2 (addendum e-mails transactionnels et mise en ligne).
Date de livraison : 13/12/2026.

## 1. État en une page

| Domaine | État du code livré | État en production (Supabase « Console depot », Stripe, GitHub Pages) |
|---|---|---|
| Design PlayStation (bleu #1269FF, rouge réservé promos/stock, nuit #101827, glace #DCE8FF) | Fait | À publier (fichiers à pousser sur GitHub) |
| Accueil en scènes continues, mouvements accessibles | Fait | À publier |
| Panier conservé, livraison, paiement, page de commande basée sur l’état serveur | Fait, 23/23 contrôles navigateur | À publier |
| **Rétractation en ligne** (bouton « Renoncer au contrat ici », obligatoire depuis le 19/06/2026) + accusé de réception par e-mail | Fait (base, site, e-mail, console) | Étape 8 en attente de ton accord |
| Paiement Stripe : signature obligatoire, idempotence, contrôle montant/devise/mode | Fait, 12/12 tests fonctions | **Non déployé** (voir § 5) |
| Base de données : règles d’accès (RLS), fonctions serveur, anti-abus | Fait, 43/43 tests | Étapes 1 à 3 appliquées ; **étapes 3b à 8 en attente de ton accord** |
| E-mails transactionnels (Resend ou Brevo) | Fait, testé avec un faux fournisseur | Compte d’envoi + domaine à fournir |
| Produit test 0,50 € (mode test Stripe, réservé admin) | Fait | Clé Stripe de **test** à fournir |
| Console d’administration (`admin.html`) | Faite, 16/16 écrans sans erreur | À publier |
| SEO (pages produits/catégories indexables, sitemap, robots, données structurées) | Fait : 56 pages générées | À publier ; à régénérer avec ton domaine |
| Accessibilité | 0 violation WCAG 2.1 AA détectée (axe) sur 9 pages | — |
| Mentions légales | Champs prévus | **Identité légale réelle à fournir** (le SIRET affiché est invalide) |

Rien n’a été fait en ton nom sur Stripe, sur GitHub, chez un fournisseur d’e-mail ou chez un registraire de domaine.
Seules les étapes 1 à 3 de la base (sauvegarde, fondations, colonnes de commandes) ont été appliquées en production ;
elles n’enlèvent rien et le site actuel fonctionne toujours avec.

## 2. Ce qui a été trouvé (audit de l’existant, 13/12/2026)

Site public (https://consoledepot.fr/) :
- mentions de démonstration visibles : « Site de démonstration : stocks, promotions et avis fictifs, paiement simulé », « Paiement simulé : aucune carte demandée » ;
- PayPal annoncé (logos, CGV, chatbot) alors que PayPal n’est pas activable sur le compte Stripe ;
- 3 avis clients fictifs (Lucas M., Inès R., Karim B.) et une note 4,7/5 affichés comme réels ;
- compte à rebours « Offre fin 31/12/2026 23:59 » alors que le code CONSOL10 n’avait aucune date de fin côté serveur ;
- formulaire de contact non relié, newsletter non ouverte, panier perdu au rechargement ;
- produits sans photo affichant « Photo à ajouter » ; stocks à 8 par défaut sur la plupart des produits ;
- routes en `#/…` : aucune page produit indexable par les moteurs ; `sitemap.xml`/`robots.txt` avec `VOTRE-DOMAINE.fr` ;
- pas de fonctionnalité de rétractation en ligne (obligatoire depuis le 19/06/2026 : la rétractation se faisait par e-mail ou courrier).

Base Supabase :
- 17 tables avec RLS active, mais des droits par défaut trop larges (TRUNCATE, écritures anonymes possibles sur plusieurs tables, fonctions SECURITY DEFINER exécutables par le public) ;
- sauvegarde de contenu lisible publiquement ; stockage d’images listable publiquement, sans limite de taille ni de type ;
- commandes : 7 au total, 0 payée (restes de tests et de simulation) ;
- protection contre les mots de passe divulgués désactivée (réglage du tableau de bord Supabase).

Paiement :
- le webhook Stripe acceptait les événements sans signature si le secret n’était pas défini ;
- un lien de paiement pouvait être recréé pour n’importe quelle commande dont on connaissait l’identifiant ;
- la page de retour de paiement affichait « commande confirmée » à partir de l’adresse de retour, sans état serveur.

Identité légale :
- le SIRET affiché (184 328 498 00029) ne passe pas le contrôle de clé (Luhn) : numéro probablement fictif ;
- champs restés à remplir dans les textes légaux : médiateur de la consommation, forme juridique, n° de TVA, hébergeur.

## 3. Cartographie du site livré

```
index.html              Boutique (application d’une page, routes #/…) — version publiée, code historique intégré
index.src.html          Source de index.html (code historique en fichiers séparés) ; « node tools/inline-legacy.mjs index.src.html index.html »
admin.html              Nouvelle console d’administration (commandes, e-mails, paiement test, studio, avis, messages, réglages)
admin-connexion.html, connexion.html, inscription.html, mon-compte.html, mot-de-passe-oublie.html, nouveau-mot-de-passe.html, confirmation.html
boutique/ categorie/<slug>/ produit/<id>/ info/<page>/   Pages statiques indexables générées (tools/build-seo.mjs)
sitemap.xml robots.txt content.json .nojekyll
assets/
  config.js cloud.js auth.js boost.js bot.js polish.css boost.css auth.css pay/*.svg    (existants)
  css/cd-ds.css          Design system de la refonte (chargé en dernier, surcharge l’historique)
  css/cd-admin.css       Console d’administration
  css/cd-seo.css         Pages statiques indexables
  css/fonts.css + fonts/ Polices hébergées sur le site (plus d’appel à Google Fonts)
  css/legacy-head.css, css/legacy-body.css   Styles historiques (sources)
  js/legacy/01…18-*.js   Scripts historiques (sources, même ordre qu’à l’origine)
  js/cd-app.js           Couche de refonte de la boutique (panier, paiement v2, page de commande, avis réels, studio…)
  js/cd-admin.js         Console d’administration
  vendor/supabase-2.45.4.js   Bibliothèque Supabase hébergée sur le site (plus de CDN tiers)
supabase/
  baseline/00_etat_initial_2026-12-13.sql   État de la base avant refonte (reconstitué)
  migrations/202612…_refonte_0x_*.sql           Étapes 1 à 8 (voir 07-DEPLOIEMENT…)
  functions/create-checkout  stripe-webhook  email-worker  admin-tools
  tests/refonte_tests.sql (43 tests SQL) · tests/local/ (banc PostgreSQL) · tests/functions/ (12 tests d’intégration)
  retour-arriere/                          Retour arrière de la base (testé) + code des fonctions d’origine
tools/build-seo.mjs  tools/inline-legacy.mjs  tools/split-manifest.json
.github/workflows/pages.yml   Publication GitHub Pages avec pages SEO régénérées chaque jour
docs/                        Ce dossier (rapports, preuves, procédures)
```

Parcours d’achat : fiche produit → panier (conservé 30 jours) → livraison (France + UE) → paiement (cartes affichées = moyens
réellement actifs) → `place_order` (prix, stock, code promo et frais calculés par le serveur) → `create-checkout` (session
Stripe) → page Stripe → retour sur `#/commande/<numéro>?t=<jeton>` qui interroge le serveur jusqu’à l’état réel → le webhook
signé confirme le paiement, décrémente le stock une seule fois et met l’e-mail de confirmation en file → `email-worker` envoie.

## 4. Décisions prises (et pourquoi)

- **Refonte progressive** : le code historique (≈ 260 Ko de script) est conservé et corrigé ; la refonte s’ajoute par
  `cd-ds.css` et `cd-app.js`. Aucune fonctionnalité existante n’a été retirée.
- **Code historique ré-intégré dans `index.html` à la publication** : mesuré sur un téléphone simulé, l’accueil s’affiche
  avec le vrai contenu en ≈ 1,9 s contre ≈ 4,3 s quand ce code est découpé en 18 fichiers. Les fichiers séparés restent la
  source à modifier.
- **Aucun avis inventé** : seuls des avis d’acheteurs vérifiés (commande payée contenant le produit), modérés dans la console.
  La note moyenne n’apparaît dans les données structurées que s’il existe de vrais avis.
- **Pas de PayPal** : il n’est pas disponible sur le compte Stripe. Moyens affichés : carte (CB, Visa, Mastercard), Apple Pay,
  Klarna (selon éligibilité) — cochables dans Réglages ; Stripe masque ce qui n’est pas éligible.
- **La page de retour de paiement ne croit jamais l’adresse de retour** : elle affiche l’état lu sur le serveur.
- **Les numéros de commande ne sont pas devinables** : chaque commande a un jeton secret (lien de suivi sans compte).
- **Commandes de test isolées** : numéros TEST-xxxxxx, exclues des statistiques, réservées aux administrateurs, uniquement
  avec la clé Stripe de test. Le site public reste en production.
- **Rétractation en ligne** (Code de la consommation, art. L. 221-21, ordonnance n° 2026-2, en vigueur depuis le
  19/06/2026, amende jusqu’à 75 000 € pour une société) : lien « Renoncer au contrat » en bas de chaque page et sur la page
  de commande, formulaire court, bouton « Confirmer la rétractation », accusé de réception par e-mail avec date, heure et
  contenu, suivi dans la console. CGV, politique de retour et FAQ mentionnent cette fonctionnalité (étape 8).
- **Contenus légaux non inventés** : l’identité de l’entreprise est à saisir dans Réglages ; rien n’est publié comme vérifié
  tant que la case « Je confirme que ces informations sont exactes » n’est pas cochée.

## 5. Ce qui reste à faire en production (rien n’a été fait sans toi)

1. **Ton accord** pour appliquer les étapes 3b à 8 de la base et déployer les 4 fonctions (détail exact dans
   `07-DEPLOIEMENT-SAUVEGARDE-RETOUR-ARRIERE.md`). L’application automatique de l’étape 4 (droits d’accès) a été bloquée
   par le mode automatique comme « action destructive ou non souhaitée » : elle retire des droits en production, elle
   n’est donc lancée qu’avec ton accord explicite.
2. Les éléments que toi seul peux fournir : voir `08-A-FOURNIR-PAR-LE-PROPRIETAIRE.md`.
3. La publication des fichiers sur GitHub et le domaine : voir `09-CHECKLIST-MISE-EN-LIGNE.md`.

## 6. Documents

- `02-SECURITE.md` — matrice de sécurité et preuves
- `03-PAIEMENT-COMMANDES-EMAILS.md` — paiement, webhooks, produit test, e-mails
- `04-DESIGN-SYSTEM-ET-STUDIO.md` — couleurs, composants, mouvements, studio visuel
- `05-SEO-PERFORMANCE-ACCESSIBILITE.md` — résultats mesurés
- `06-TESTS-ET-PREUVES.md` — tests réellement exécutés, avec leurs sorties dans `preuves/`
- `07-DEPLOIEMENT-SAUVEGARDE-RETOUR-ARRIERE.md` — configuration, ordre de déploiement, sauvegardes, retour arrière
- `08-A-FOURNIR-PAR-LE-PROPRIETAIRE.md` — comptes, secrets et validations à fournir
- `09-CHECKLIST-MISE-EN-LIGNE.md` — liste finale avant ouverture
- `../CHANGELOG.md` — toutes les modifications du code existant
