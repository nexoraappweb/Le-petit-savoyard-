# Sécurité — matrice, corrections et preuves

Principe : le navigateur n’est jamais cru. Prix, stock, codes promo, frais de port, état de paiement, droits d’administration
et envoi d’e-mails sont décidés côté serveur (PostgreSQL + fonctions Edge). Les identifiants T01…T25b renvoient aux tests
de `supabase/tests/refonte_tests.sql` (sortie complète : `preuves/tests-base-de-donnees.txt`), F1…F11 aux tests des
fonctions (`preuves/tests-fonctions-edge.txt`), P… aux contrôles navigateur (`preuves/tests-parcours-navigateur.txt`).

## Matrice

| Risque | Avant | Après (code livré) | Preuve |
|---|---|---|---|
| Montant modifié dans le navigateur | Prix relus en base (correct) | `place_order` : prix, remise, frais et total calculés en base ; le navigateur n’envoie que des identifiants et quantités | T01, P8 |
| Paiement confirmé sans paiement | Retour Stripe affichait « confirmée » | Page de commande = état serveur uniquement ; confirmation seulement par webhook signé | P13–P15, F7 |
| Webhook Stripe falsifié | Signature optionnelle | Signature HMAC obligatoire (tolérance 5 min), secret absent = refus (Stripe réessaie 3 jours) | F6 |
| Événement rejoué / doublon | Non géré | Table `stripe_events` (idempotence) ; stock décrémenté et e-mail envoyé une seule fois | T13, F7 |
| Montant, devise ou mode incohérents | Contrôle partiel | Montant + devise EUR + mode (live/test) comparés à la commande | T14, T14b, F8 |
| Paiement d’une commande d’autrui | Session recréable par identifiant | Commande invité : jeton secret obligatoire ; commande de compte : même compte ou admin ; ancien lien limité à 2 h | F1, F3, F5 |
| Commandes de test mélangées aux vraies | — | `is_test`, numéros TEST-…, admin + clé `sk_test` uniquement, exclues des stats | T02, T03, T07, F4 |
| Devenir administrateur | Insertion possible selon les droits par défaut | Écriture `admins` retirée à anon/authenticated ; `grant_owner_admin` non exécutable | T09, T09b, T24 |
| Modifier contenus, promos, commandes | Droits par défaut larges | Écritures retirées ; seules les fonctions serveur et les admins écrivent | T10, T10b, T10c, T17b |
| Lire les commandes / e-mails d’autrui | RLS correcte sur commandes | + file d’e-mails réservée admin ; suivi par numéro + jeton (sans e-mail exposé) | T11, T11b, T12 |
| Sauvegardes lisibles publiquement | Oui (`backup-…` dans site_content) | Lecture publique limitée aux clés `content` et `settings` | T08 |
| Fonctions SECURITY DEFINER exposées | Exécutables par anon | `search_path=''`, droits EXECUTE retirés au public pour les fonctions internes (`svc_*`, secrets) | T21, T21b |
| Listing / dépôt de fichiers | Listing public, pas de limite | Listing réservé admin, 50 Mo max, types image/vidéo autorisés seulement | T22 |
| Faux avis | 3 avis fictifs | Avis uniquement après achat payé du produit, prénom + initiale, modération admin, `user_id` non lisible | T19, T19b, T19c |
| Rétractation déposée pour la commande d’autrui | — | Identification par lien de suivi (jeton), compte du client, ou numéro + e-mail de la commande ; 10 demandes/h et 5 échecs/h par IP ; demandes lisibles par les seuls admins | T26, T26f |
| Spam formulaire / newsletter / chatbot | Aucun | Limites par IP hachée : contact 5/h et 20/j, newsletter 5/h, chatbot 60/h ; commandes 10/10 min et 40/j | T18, T20 |
| Énumération des numéros de commande | Suivi par numéro + e-mail | + limites 20 essais/10 min/IP et 10/h/numéro | T18 |
| XSS | Échappement présent dans l’historique | Nouveau code : échappement systématique (`esc`), URLs du studio filtrées (https ou chemin local), aucun HTML libre accepté | revue de code + P20 |
| Clé `service_role` dans le navigateur | Absente | Toujours absente : uniquement dans les fonctions Edge (variables d’environnement Supabase) | `grep` du dépôt (aucune occurrence) |
| CORS des fonctions | Ouvert | `create-checkout` et `admin-tools` : origines autorisées = site (SITE_ORIGINS + `site_url`) | F5 |
| Dépendances tierces au chargement | CDN jsDelivr + Google Fonts | Bibliothèque Supabase et polices hébergées sur le site (pas de fuite d’IP vers des tiers, pas de risque CDN) | — |
| Cartes de source (source maps) | — | Aucune carte de source publiée | — |
| Mots de passe divulgués | Protection désactivée | **À activer par toi** dans Supabase (Authentication → Policies/Password security) | — |

## Secrets

Les secrets ne sont jamais dans le dépôt ni dans le navigateur. Ils se saisissent dans le tableau de bord Supabase
(Edge Functions → Secrets) :

| Secret | Rôle | Obligatoire |
|---|---|---|
| `STRIPE_SECRET_KEY` | clé Stripe de production (`sk_live_…` ou clé restreinte `rk_live_…`) | oui (déjà présent : utilisé par la fonction actuelle) |
| `STRIPE_WEBHOOK_SECRET` | secret de signature du webhook de production (`whsec_…`) | **oui** — sans lui, aucun paiement n’est confirmé |
| `STRIPE_TEST_SECRET_KEY` | clé Stripe de test (`sk_test_…`) pour le produit à 0,50 € | pour le paiement test |
| `RESEND_API_KEY` ou `BREVO_API_KEY` | envoi des e-mails | pour les e-mails |
| `EMAIL_FROM` | ex. `CONSOL DÉPÔT <commandes@ton-domaine.fr>` (domaine vérifié chez le fournisseur) | pour les e-mails |
| `EMAIL_REPLY_TO` | adresse de réponse (facultatif) | non |
| `SITE_ORIGINS` | origines autorisées, ex. `https://www.ton-domaine.fr,https://nexoraappweb.github.io` | non (valeur par défaut : github.io) |

Le secret du webhook de **test** est créé automatiquement par la console (bouton « Créer le webhook de test ») et rangé
dans le coffre-fort Supabase (Vault), jamais affiché.

## Points restant sous ta responsabilité

- Activer la protection contre les mots de passe divulgués et vérifier les URL de redirection d’authentification
  (Authentication → URL Configuration : ajouter ton domaine).
- Garder la clé `service_role` hors de tout fichier du site.
- Activer l’authentification à deux facteurs sur Stripe, Supabase, GitHub et chez ton registraire de domaine.
