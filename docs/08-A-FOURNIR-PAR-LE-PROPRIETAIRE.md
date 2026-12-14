# À fournir ou à valider par le propriétaire

Ces opérations exigent ton compte, un secret ou une décision. Elles **n’ont pas été faites** et ne sont pas présentées
comme faites. Chaque ligne indique où agir et ce que la console permet ensuite de vérifier.

## A. Indispensable avant d’ouvrir les ventes

| # | Élément | Où | Vérification |
|---|---|---|---|
| A1 | **Accord pour la mise en production base + fonctions** (étapes 3b à 8, 4 fonctions Edge) | réponse dans la conversation | console → Tableau de bord tout au vert |
| A2 | **Identité légale réelle** : dénomination, forme juridique, capital, SIREN/SIRET valide, RCS/RM, adresse du siège, n° de TVA intracommunautaire (ou mention d’exonération), directeur de la publication | 1) console → Réglages → Identité de l’entreprise (utilisée dans les e-mails et les données structurées), cocher « informations exactes » ; 2) les mêmes informations dans les textes « Page Mentions légales » et « Page CGV » (administration historique → Contenus) | le SIRET est contrôlé (clé de Luhn) ; celui affiché aujourd’hui (184 328 498 00029) est **invalide** |
| A3 | **Médiateur de la consommation** (nom, adresse, site) — obligatoire pour vendre à des particuliers | administration historique → Contenus → « Page CGV » (+ champ Médiateur dans Réglages) | plus aucun « [ … ] » dans la page CGV |
| A4 | **Hébergeur** à citer dans les mentions légales : GitHub Inc. (GitHub Pages) et Supabase (base de données) | administration historique → Contenus → « Page Mentions légales » | plus aucun « [ … ] » dans la page |
| A5 | **Secret du webhook Stripe de production** `STRIPE_WEBHOOK_SECRET` (si absent) | Stripe → Développeurs → Webhooks → endpoint `…/stripe-webhook` → « Secret de signature », puis Supabase → Edge Functions → Secrets | console → Tableau de bord : « Webhook de production » vert |
| A6 | **Stocks réels** : 32 produits affichent encore la valeur par défaut 8 | console historique → Produits | — |
| A7 | **Photos** manquantes : manettes « Wolverine », plusieurs coques Slim, `psvr2-horizon`… (visuel de remplacement affiché en attendant) | console historique → Produits → images | aucune silhouette « visuel à venir » |
| A8 | **Variantes SSD** « 1 To / 2 To » au même prix et non sélectionnables : créer deux produits ou un seul prix exact | console historique → Produits | — |
| A9 | **Allégation « n°1 en France et en Europe »** (titre de l’accueil) : à justifier (étude datée) ou à reformuler — risque de pratique commerciale trompeuse | console historique → Contenus → Hero titre | — |
| A10 | **Domaine** : nom de domaine acheté chez un registraire | ton registraire | — |
| A11 | **Relecture des textes ajoutés** aux CGV (art. 8), à la politique de retour et à la FAQ pour la rétractation en ligne (étape 8) — idéalement par un juriste | administration historique → Contenus | — |

## B. Pour les e-mails clients

| # | Élément | Où |
|---|---|---|
| B1 | Compte **Resend** (recommandé) ou **Brevo** | resend.com / brevo.com |
| B2 | Domaine d’envoi vérifié : enregistrements **SPF, DKIM, DMARC** chez ton registraire (valeurs données par le fournisseur) | DNS du domaine |
| B3 | Secrets Supabase `RESEND_API_KEY` (ou `BREVO_API_KEY`) et `EMAIL_FROM` (ex. `CONSOL DÉPÔT <commandes@ton-domaine.fr>`) | Supabase → Edge Functions → Secrets |
| B4 | Adresse qui reçoit les alertes (par défaut : premier administrateur) — facultatif : réglage `email_admin` | console → Réglages |
| B5 | E-mails d’authentification Supabase (confirmation de compte, mot de passe oublié) envoyés depuis ton domaine : SMTP personnalisé + modèles en français | Supabase → Authentication → Emails / SMTP |

## C. Pour le paiement test à 0,50 €

| # | Élément | Où |
|---|---|---|
| C1 | Clé Stripe **de test** `STRIPE_TEST_SECRET_KEY` (`sk_test_…` ou clé restreinte `rk_test_…`) | Stripe (mode test) → Développeurs → Clés API, puis Supabase → Secrets |
| C2 | Cliquer « Créer le webhook de test » | console → Tableau de bord |

## D. Publication

| # | Élément | Où |
|---|---|---|
| D1 | Envoyer les fichiers du dossier livré dans le dépôt GitHub `nexoraappweb/Le-petit-savoyard-` (remplacement complet) | GitHub (glisser-déposer ou `git push`) |
| D2 | Paramètres → Pages → Source : « GitHub Actions » (pages SEO régénérées chaque jour) | GitHub |
| D3 | Paramètres → Pages → Custom domain : ton domaine + « Enforce HTTPS » ; DNS : `CNAME www → nexoraappweb.github.io` et 4 enregistrements A de GitHub Pages pour le domaine nu | GitHub + registraire |
| D4 | Après le domaine : console → Réglages → « Adresse du site » = `https://www.ton-domaine.fr/` ; secret `SITE_ORIGINS` ; Supabase → Authentication → URL Configuration (Site URL + Redirect URLs) | console + Supabase |
| D5 | Google Search Console : ajouter le domaine, envoyer `sitemap.xml` | search.google.com/search-console |

## E. Sécurité des comptes (recommandé)

- Activer la double authentification sur Stripe, Supabase, GitHub et le registraire.
- Supabase → Authentication → activer la protection contre les mots de passe divulgués.
- Stripe → Webhooks : ajouter `charge.dispute.created` et `charge.dispute.closed`.
- Après 2 à 4 semaines sans incident : supprimer la sauvegarde `backup_20261213` et la clé `backup-…` de `site_content`.
