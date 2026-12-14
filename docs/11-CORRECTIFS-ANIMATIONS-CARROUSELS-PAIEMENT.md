# Correctifs — 14 décembre 2026

## Animations
Le script d'apparition ne laisse plus les blocs en attente si `IntersectionObserver` n'est pas disponible. Lorsque l'appareil demande une réduction des mouvements, les éléments sont affichés immédiatement sans effet animé.

## Carrousels
Les pistes de produits utilisent un défilement horizontal avec accrochage par carte. Les commandes précédent/suivant restent visibles sur téléphone et ordinateur. Le déplacement se base sur la largeur réelle de la carte, avec repli si `scrollTo` n'est pas disponible.

## Favicon
Les favicons sont générés depuis le logo `assets/logo.webp` :
- `assets/favicon.ico`
- `assets/favicon-16.png`
- `assets/favicon-32.png`
- `assets/favicon-192.png`
- `assets/apple-touch-icon.png`

Les pages HTML utilisent ces fichiers depuis la racine du domaine.

## Paiement test de l'administration
Le parcours vérifie l'adresse e-mail, la clé Stripe TEST et l'existence du produit test. Si le webhook TEST n'est pas configuré, la console tente de le créer via la fonction `admin-tools`. L'URL de retour est calculée avec `new URL('index.html', location.href)` et les erreurs serveur sont affichées avec un message exploitable.

## À vérifier lors de la mise en ligne
Le paquet ne peut pas modifier les secrets ni déployer les fonctions Edge dans le projet Supabase à distance. Pour que le paiement test se termine et que son statut soit confirmé, le projet Supabase doit contenir `STRIPE_TEST_SECRET_KEY`, et les fonctions `admin-tools`, `create-checkout` et `stripe-webhook` doivent être déployées. Le webhook TEST doit être créé et son secret conservé dans Vault.
