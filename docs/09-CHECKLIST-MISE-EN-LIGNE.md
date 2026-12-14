# Checklist finale de mise en ligne

Cocher dans l’ordre. « Console » = `admin.html` (connexion administrateur).

## 1. Base et serveur (Supabase « Console depot »)
- [ ] Étapes 3b, 4, 5, 6, 7, 8 appliquées (accord donné) — `select * from supabase_migrations.schema_migrations` les liste
- [ ] Tests SQL rejoués en production (`supabase/tests/refonte_tests.sql`, annulés à la fin) : 43/43
- [ ] Fonctions déployées : `create-checkout` (JWT requis), `stripe-webhook` (JWT non requis), `email-worker` (JWT non requis), `admin-tools` (JWT requis)
- [ ] Secrets présents : `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY` (ou `BREVO_API_KEY`), `EMAIL_FROM`
- [ ] Console → Tableau de bord : Stripe production vert, webhook vérifié, tâches planifiées actives, fournisseur e-mail configuré
- [ ] Authentication : protection mots de passe divulgués activée ; Site URL et Redirect URLs avec le domaine

## 2. Stripe
- [ ] Webhook de production : 5 événements actuels + `charge.dispute.created`, `charge.dispute.closed`
- [ ] Moyens de paiement cochés dans Console → Réglages = ceux voulus (carte obligatoire ; Apple Pay nécessite la vérification du domaine dans Stripe → Paramètres → Moyens de paiement → Apple Pay)
- [ ] Paiement test 0,50 € (clé de test) : carte 4242… → commande TEST payée, e-mail reçu ; carte 4000 0000 0000 0002 → échec affiché

## 3. Contenus et légal
- [ ] Identité légale réelle saisie (Réglages + pages Mentions légales et CGV), SIRET valide, case « informations exactes » cochée
- [ ] Médiateur, hébergeur, TVA : plus aucun « [ … ] » dans les pages légales
- [ ] Stocks réels saisis ; photos manquantes ajoutées ; variantes SSD corrigées
- [ ] Allégation « n°1 » justifiée ou reformulée
- [ ] Aucune mention « démonstration », « simulé », « fictif » sur le site (étape 7 + vérification visuelle)

## 4. Publication et domaine
- [ ] Fichiers envoyés sur GitHub ; Pages → Source « GitHub Actions » ; action « Publier le site » verte
- [ ] Domaine relié, HTTPS forcé ; Réglages → Adresse du site = domaine ; `SITE_ORIGINS` à jour
- [ ] `https://ton-domaine/sitemap.xml` et `/robots.txt` affichent le domaine (régénérés automatiquement par l’action)
- [ ] Search Console : domaine validé, sitemap envoyé

## 5. E-mails
- [ ] SPF, DKIM, DMARC validés chez le fournisseur
- [ ] Console → « Envoyer un e-mail de test » reçu (boîte Gmail + Outlook, pas en indésirables)
- [ ] E-mails Supabase Auth (confirmation, mot de passe oublié) envoyés depuis le domaine, en français

## 6. Recette réelle (après tout le reste)
- [ ] Commande réelle de faible montant payée par carte → page « Commande confirmée », e-mail reçu, stock −1
- [ ] Remboursement de cette commande depuis Stripe → statut « remboursée » dans la console, e-mail reçu
- [ ] Saisie d’un numéro de suivi dans la console → e-mail « expédiée » avec lien transporteur
- [ ] Formulaire de contact → message visible dans la console + alerte reçue
- [ ] Rétractation de la commande de test réelle (lien « Renoncer au contrat ») → accusé de réception reçu, demande visible dans Console → Messages
- [ ] Mobile (iPhone Safari, Android Chrome) : accueil, fiche, panier, paiement Apple Pay / Klarna si actifs
- [ ] PageSpeed Insights (mobile) sur l’accueil et une fiche produit : noter LCP, INP, CLS

## 7. Après ouverture
- [ ] Surveiller 7 jours : Console → E-mails (aucun « échec »), Stripe → Webhooks (aucune erreur)
- [ ] Après 2 à 4 semaines : supprimer `backup_20261213` et la clé `backup-…` de `site_content`
