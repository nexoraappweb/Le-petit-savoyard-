# Pages d'authentification : installation

## 1. Copier les fichiers
Place à la racine du site, à côté de `index.html` : les 6 fichiers `.html` et le dossier `assets/`.

## 2. `assets/config.js`
Déjà renseigné avec l'URL et la clé **anon** du projet. Ne mets jamais la clé `service_role` dans le site.
Le nom de la boutique se change aussi dans ce fichier (`SITE_NAME`).

## 3. SQL
Déjà appliqué sur le projet (migrations 01 à 03). `supabase.sql` en est la copie.

## 4. Régler Supabase > Authentication
- **URL Configuration** : Site URL = l'adresse du site (ex. `https://ton-compte.github.io/ton-depot/`).
  Redirect URLs : ajouter `.../confirmation.html` et `.../nouveau-mot-de-passe.html`.
- **Providers > Email** : activer « Confirm email », longueur minimale du mot de passe = 8.
- **Email Templates** : traduire les modèles en français (confirmation, mot de passe oublié, lien magique, changement d'e-mail).
- **SMTP** : brancher un vrai service d'envoi avant la mise en ligne (l'envoi par défaut de Supabase est très limité).

## 5. Premier administrateur
Crée ton compte via `inscription.html`, puis lance en SQL la requête commentée en bas de `supabase.sql` avec ton e-mail.

## Pages
| Fichier | Rôle |
|---|---|
| connexion.html | Connexion, lien magique, renvoi de la confirmation |
| inscription.html | Création de compte |
| mot-de-passe-oublie.html | Demande du lien de réinitialisation |
| nouveau-mot-de-passe.html | Choix du nouveau mot de passe (depuis le lien reçu) |
| confirmation.html | Arrivée depuis l'e-mail de confirmation / lien magique |
| mon-compte.html | Profil, commandes, e-mail, mot de passe, déconnexion, suppression du compte |

## Important : l'administration du site
Dans le `index.html` actuel, `#/admin` est accessible à tout le monde. Une fois le site branché sur Supabase,
appelle `await CD.requireAdmin()` au chargement de l'admin (charger `config.js` et `auth.js` ainsi que le script Supabase),
et surtout n'écris dans la base qu'avec la session connectée : ce sont les règles RLS du SQL qui protègent réellement les données.

## Commandes
Le site ne doit pas écrire dans `orders` directement : il appelle `sb.rpc('create_order', {...})`, qui recalcule prix et stock côté base.

## Non testé
Ces fichiers n'ont pas été exécutés contre un vrai projet Supabase. Teste dans l'ordre : inscription, confirmation, connexion, mot de passe oublié, compte.
