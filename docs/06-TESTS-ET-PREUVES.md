# Tests réellement exécutés et preuves

Tous les tests ci-dessous ont été exécutés les 13 et 14/12/2026 ; leurs sorties brutes sont dans `preuves/`.
Ils tournent sur des copies locales (aucune commande ni paiement réel n’a été créé, aucun e-mail réel envoyé).

| Ensemble | Résultat | Sortie | Comment le relancer |
|---|---|---|---|
| Base de données (sécurité, prix, stock, paiements, e-mails, limites anti-abus, compatibilité avec l’ancien site) | **43/43** | `preuves/tests-base-de-donnees.txt` | `supabase/tests/refonte_tests.sql` (se termine par une annulation : rien n’est conservé) |
| Fonctions Edge (create-checkout, stripe-webhook, email-worker, admin-tools) avec faux Stripe et faux Resend | **12/12** | `preuves/tests-fonctions-edge.txt` | `supabase/tests/functions/` (`npm install` puis `node --test`) |
| Parcours d’achat dans Chrome (de la fiche produit à la confirmation, rétractation, échec, reprise, annulation, contact) | **23/23** | `preuves/tests-parcours-navigateur.txt` | banc de test local (serveur de fichiers + Supabase/Stripe simulés) |
| Console d’administration : 8 onglets × ordinateur et mobile, sans erreur JavaScript ni débordement | **16/16** | `preuves/tests-console-admin.txt` | idem |
| Accessibilité automatique (axe-core, WCAG 2.1 AA) sur 9 pages | **0 violation** | `preuves/tests-accessibilite-axe.txt` | idem |
| Retour arrière de la base : refonte appliquée puis annulée, comparaison avec l’état d’origine | **identique** (hors 2 politiques sur les 2 nouvelles tables, conservées) | `preuves/test-retour-arriere.txt` | `supabase/retour-arriere/retour_arriere_base.sql` |
| Pages SEO : titres uniques, URL canoniques, JSON-LD valide | **57 pages, 0 erreur** | voir `05-SEO-…` | `node tools/build-seo.mjs …` |
| Performance avant / après | voir tableau | `preuves/mesures-performance.txt` | banc de mesure local HTTP/2 |

## Détail des 23 contrôles navigateur

P1 ajout au panier · P2 panier conservé après rechargement · P3 saisie automatique des champs · P4 libellés visibles ·
P5 moyens de paiement affichés = moyens actifs, sans PayPal · P6 bouton « Commander avec obligation de paiement » ·
P7 CGV obligatoires · P8 la commande envoyée au serveur ne contient aucun montant · P9 acceptation des CGV transmise ·
P10 création du paiement avec le jeton de la commande · P11 redirection vers Stripe · P12 compatibilité avec l’ancienne
base (repli `create_order`) · P13 retour de Stripe = « vérification du paiement » (pas de confirmation sur la foi de
l’adresse) · P14 confirmation affichée seulement quand le serveur dit « payée » · P15 récapitulatif juste · P16 bouton « Renoncer au contrat ici » sur une commande payée · P17 rétractation
confirmée avec numéro + jeton, accusé annoncé · P18 page « Renoncer au contrat » + lien permanent en pied de page,
erreur claire si commande introuvable · P19 échec
affiché clairement · P20 nouvelle tentative de paiement · P21 annulation : panier conservé · P22 formulaire de contact
enregistré · P23 aucune erreur JavaScript sur 11 pages.

## Ce qui n’a pas pu être testé ici (et pourquoi)

- **Paiement Stripe réel et webhook réel** : la mise en production des fonctions attend ton accord et la clé de test.
  Procédure : `09-CHECKLIST-MISE-EN-LIGNE.md` § 2 et § 6.
- **Envoi réel d’e-mails et délivrabilité** : nécessite ton compte Resend/Brevo et les DNS de ton domaine.
- **Mesures de performance réelles des visiteurs** : possibles seulement après mise en ligne (PageSpeed Insights).
- **Lecteurs d’écran** (VoiceOver, TalkBack) : à faire pendant la recette réelle.
- **Tests SQL sur la vraie base** : prévus juste après l’application des étapes 3b à 8, avec annulation finale.

Note : les tests des fonctions Edge s’exécutent sur une base de test fraîchement recréée (ils modifient son état).

## Environnement de test

- PostgreSQL 16 avec une imitation des schémas Supabase (`auth`, `storage`, `vault`, `net`, `cron`) :
  `supabase/tests/local/00_supabase_stubs.sql`, puis l’état initial reconstitué (`supabase/baseline/`), le contenu réel
  du 13/12/2026 (`01_seed.sql`) et les migrations dans l’ordre.
- Fonctions Edge exécutées avec Node 22 (le code TypeScript est exécuté tel quel), API REST de Supabase, Stripe et Resend
  simulées par de petits serveurs locaux ; signatures Stripe calculées comme le fait Stripe (HMAC-SHA256).
- Chrome piloté par Playwright ; appels Supabase et Stripe interceptés et simulés.
