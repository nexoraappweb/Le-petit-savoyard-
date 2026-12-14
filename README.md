# CONSOL DÉPÔT — boutique PlayStation (refonte décembre 2026)

Site statique publié sur GitHub Pages, données et paiements sur Supabase + Stripe.

**Commencer par `docs/01-RAPPORT-DE-LIVRAISON.md`** (état, décisions, ce qui reste à faire), puis
`docs/09-CHECKLIST-MISE-EN-LIGNE.md`.

## En bref
- Boutique : `index.html` (routes `#/…`), pages de compte (`connexion.html`…), console d’administration `admin.html`.
- Pages indexables générées : `boutique/`, `categorie/`, `produit/`, `info/`, `sitemap.xml`, `robots.txt`
  (`node tools/build-seo.mjs --site-url https://…/`).
- Code historique : sources dans `index.src.html`, `assets/js/legacy/`, `assets/css/legacy-*.css` ; après modification,
  `node tools/inline-legacy.mjs index.src.html index.html` (fait automatiquement par l’action GitHub).
- Refonte : `assets/css/cd-ds.css` (design system), `assets/js/cd-app.js` (boutique), `assets/js/cd-admin.js` (console).
- Serveur : `supabase/migrations/` (étapes 1 à 8), `supabase/functions/` (create-checkout, stripe-webhook, email-worker,
  admin-tools), tests dans `supabase/tests/`, retour arrière dans `supabase/retour-arriere/`.

## Documentation (`docs/`)
| Fichier | Contenu |
|---|---|
| 01-RAPPORT-DE-LIVRAISON | audit, cartographie, décisions, état de la production |
| 02-SECURITE | matrice de sécurité, secrets |
| 03-PAIEMENT-COMMANDES-EMAILS | Stripe, webhooks, produit test 0,50 €, e-mails, rétractation en ligne, DNS |
| 04-DESIGN-SYSTEM-ET-STUDIO | couleurs, composants, mouvement, studio visuel |
| 05-SEO-PERFORMANCE-ACCESSIBILITE | résultats mesurés |
| 06-TESTS-ET-PREUVES | tests exécutés, sorties dans `preuves/` |
| 07-DEPLOIEMENT-SAUVEGARDE-RETOUR-ARRIERE | ordre de mise en production, configuration, sauvegardes, retour arrière |
| 08-A-FOURNIR-PAR-LE-PROPRIETAIRE | comptes, secrets, validations que toi seul peux fournir |
| 09-CHECKLIST-MISE-EN-LIGNE | liste finale avant ouverture |
| 10-AUTHENTIFICATION-SUPABASE | réglages des comptes clients (URL, e-mails, SMTP) |

Le journal des modifications du code existant est dans `CHANGELOG.md`.

## Sécurité
- Seule la clé publique `anon` figure dans le site (`assets/config.js`). Jamais la clé `service_role`.
- Les secrets (Stripe, fournisseur d’e-mail) se saisissent dans Supabase → Edge Functions → Secrets.
