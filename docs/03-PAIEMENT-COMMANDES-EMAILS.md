# Paiement, commandes et e-mails transactionnels

## 1. Parcours de paiement

1. Le client valide le panier. Le navigateur envoie uniquement : identifiants produits, quantités, coordonnées de livraison,
   code promo éventuel, acceptation des CGV (version 2026-12-12).
2. `place_order` (fonction PostgreSQL) : vérifie le pays (France + Union européenne), le stock (lignes en double cumulées),
   le code promo (réservé à la création, libéré si le paiement échoue), calcule le total, crée la commande `pending` avec
   un jeton secret (`track_token`). Limites : 10 commandes / 10 min et 40 / jour par adresse IP (hachée).
3. `create-checkout` (fonction Edge) : vérifie le droit de payer cette commande (jeton ou compte), refuse les commandes
   payées, expirées (> 48 h) ou en cours de vérification, crée la session Stripe Checkout avec :
   - les lignes reconstruites depuis la base (jamais depuis le navigateur) et le contrôle que leur somme = total ;
   - les moyens de paiement cochés dans Réglages (carte toujours active) via `allowed_payment_method_types` ;
   - retour : `#/commande/<numéro>?t=<jeton>&retour=stripe`, annulation : `#/panier?paiement=annule`.
4. Retour sur le site : la page de commande interroge `order_status_public` (numéro + jeton) toutes les 2,5 s pendant 90 s,
   puis toutes les 15 s jusqu’à 10 min. Elle affiche : payée / en cours de vérification / en attente / échouée /
   remboursée. Le panier n’est vidé que lorsque la commande est **payée selon le serveur**.
5. Annulation sur Stripe : le panier est conservé et un bouton permet de reprendre le paiement.
6. Paiement échoué : la commande peut être repayée depuis sa page (même numéro, nouvelle session).

## 2. Webhook Stripe (`stripe-webhook`)

- Signature HMAC-SHA256 vérifiée (en-tête `Stripe-Signature`, tolérance 300 s). Sans secret configuré : refus (500) —
  Stripe réessaie pendant 3 jours, aucun événement n’est perdu une fois le secret saisi.
- Le mode de l’événement (live/test) doit correspondre au secret utilisé ; la session est relue chez Stripe.
- Idempotence : chaque `evt_…` est enregistré dans `stripe_events` ; un événement rejoué ne refait rien.
- `checkout.session.completed` / `async_payment_succeeded` : contrôle montant + devise + mode → commande payée, moyen de
  paiement enregistré (carte, Apple Pay, Klarna…), stock décrémenté **une fois**, e-mail « commande confirmée » mis en file.
  Paiement arrivé après annulation automatique (> 48 h) : la commande est rétablie et son code promo de nouveau compté.
  Montant, devise ou mode incohérents : paiement non validé + alerte administrateur (à vérifier dans Stripe).
- Paiement différé (`unpaid` à la fin du Checkout) : « en cours de vérification » + e-mail « paiement en attente ».
- `async_payment_failed` / `expired` : commande échouée, code promo libéré, e-mail d’échec (sauf session périmée remplacée).
- `charge.refunded` : remboursement partiel ou total, e-mail à chaque nouveau montant.
- `charge.dispute.created` / `closed` : litige enregistré + alerte admin (événements à ajouter au webhook Stripe, voir § 5).

## 3. Produit test « TEST PAIEMENT STRIPE » à 0,50 €

- Défini côté serveur (`private.test_catalog`), invisible du catalogue public, sans stock.
- Utilisable uniquement depuis la console (onglet « Paiement test 0,50 € »), par un administrateur connecté.
- Commande `TEST-xxxxxx`, `is_test = true`, exclue des statistiques.
- Session créée avec `STRIPE_TEST_SECRET_KEY` (clé `sk_test_…` ou `rk_test_…`). Sans cette clé : message clair
  « paiement test non configuré » — le site public reste en production.
- Cartes de test Stripe : 4242 4242 4242 4242 (accepté), 4000 0000 0000 0002 (refusé), date future, CVC quelconque.
- Le webhook de test se crée depuis la console (« Créer le webhook de test ») : il pointe vers la même fonction, son secret
  est rangé dans le coffre-fort Supabase.

## 4. E-mails transactionnels

Envoyés côté serveur par `email-worker`, à partir d’une file (`email_outbox`) alimentée par la base — jamais par le
navigateur.

| Événement | E-mail | Déclencheur |
|---|---|---|
| Paiement confirmé par le webhook | Commande confirmée (récapitulatif, livraison, lien de suivi) | `svc_payment_succeeded` |
| Paiement différé | Paiement en cours de vérification | `svc_payment_processing` |
| Paiement échoué / session expirée | Paiement non abouti + lien pour réessayer | `svc_payment_failed` |
| Expédition (transporteur + numéro saisis dans la console) | Commande expédiée + lien de suivi transporteur | déclencheur `tg_order_shipped` |
| Remboursement partiel ou total | Remboursement effectué | `svc_refund` |
| Rétractation en ligne (« Confirmer la rétractation ») | Accusé de réception : date, heure (Paris), contenu de la demande, prochaines étapes | `request_withdrawal` |
| Échec définitif d’envoi, litige, message de contact, rétractation | Alerte administrateur | `alert_admin` |

- HTML adaptatif + version texte, vouvoiement, couleurs de la marque, bandeau « TEST » pour les commandes de test.
- Délais annoncés : France 48 à 72 h ouvrables ; Italie, Espagne, Portugal, Belgique, Luxembourg, Allemagne 3 à 5 jours ;
  autres pays de l’UE 5 à 7 jours.
- Idempotence : clé unique par événement (`paid:<commande>`, `shipped:<commande>`…) + en-tête `Idempotency-Key` chez Resend.
- Relances automatiques : 1 min, 5 min, 30 min, 2 h, 6 h ; après 6 échecs → « échec » + alerte admin. Bouton « Renvoyer »
  dans la console. Sans fournisseur configuré, les e-mails attendent dans la file (rien n’est perdu).
- Déclenchement : immédiat après chaque webhook + tâche planifiée chaque minute (`cd-email-worker`, pg_cron).

### Configuration du domaine d’envoi (obligatoire pour arriver en boîte de réception)

Chez le fournisseur (Resend ou Brevo), ajouter ton domaine, puis créer chez ton registraire DNS les enregistrements qu’il
affiche. Ils ressemblent à ceci (les valeurs exactes viennent du fournisseur) :

| Type | Nom | Valeur (exemple) | Rôle |
|---|---|---|---|
| TXT | `send` ou `@` | `v=spf1 include:amazonses.com ~all` (Resend) / `v=spf1 include:spf.brevo.com ~all` (Brevo) | SPF |
| TXT ou CNAME | `resend._domainkey` / `brevo1._domainkey` | clé fournie | DKIM |
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:dmarc@ton-domaine.fr` (passer à `p=quarantine` après 2 à 4 semaines) | DMARC |

Puis saisir dans Supabase : `RESEND_API_KEY` (ou `BREVO_API_KEY`) et `EMAIL_FROM` (adresse du domaine vérifié). La
console (Tableau de bord → « Envoyer un e-mail de test ») vérifie la chaîne complète.

## 5. Rétractation en ligne (depuis le 19/06/2026)

- Accès : lien « Renoncer au contrat » en bas de chaque page (pied de page, toujours visible) et bloc « Droit de
  rétractation » sur la page de suivi d’une commande payée ; page dédiée `#/retractation`.
- Parcours en deux temps : bouton « Renoncer au contrat ici » → formulaire court (commande, nom, e-mail pour l’accusé,
  toute la commande ou une partie) → bouton « Confirmer la rétractation ». Aucun motif demandé.
- Identification : lien de suivi (jeton), compte client connecté, ou numéro + e-mail de la commande. Commandes payées
  uniquement (une commande non payée n’engage pas le client).
- Accusé de réception envoyé aussitôt par e-mail (date, heure, contenu de la demande, référence) + alerte à l’administrateur.
- Suivi dans la console → Messages : reçue → retour en cours → remboursée (ou refusée, ex. produit exclu descellé).
  Le remboursement lui-même se fait dans Stripe (le webhook met la commande à jour et envoie l’e-mail de remboursement).

## 6. Réglages Stripe recommandés (à faire par toi)

- Webhook de production existant (`…/functions/v1/stripe-webhook`) : ajouter `charge.dispute.created` et
  `charge.dispute.closed` aux événements déjà cochés (`checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`).
- Copier son « secret de signature » (`whsec_…`) dans le secret Supabase `STRIPE_WEBHOOK_SECRET` s’il n’y est pas déjà.
- Moyens de paiement actifs sur le compte : carte, Apple Pay, Klarna, Link, Bancontact, EPS, BLIK, Amazon Pay… Le site
  n’affiche que ceux cochés dans Réglages ; Stripe masque ceux qui ne sont pas éligibles pour le client.
  PayPal, Google Pay et « Cartes Bancaires » ne sont pas disponibles sur ce compte à la date de l’audit.
