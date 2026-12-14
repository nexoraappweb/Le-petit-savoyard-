# SEO, performance et accessibilité — résultats mesurés

## 1. SEO

Problème de départ : la boutique fonctionne avec des adresses `#/produit/…`, que les moteurs n’indexent pas comme des pages
distinctes ; `sitemap.xml` et `robots.txt` contenaient `VOTRE-DOMAINE.fr`.

Livré :
- `tools/build-seo.mjs` génère, depuis le catalogue publié dans Supabase, **56 pages statiques réelles** :
  `boutique/`, 12 `categorie/<slug>/`, 37 `produit/<id>/`, 6 `info/<page>/` (CGV, livraison, retours, mentions légales,
  confidentialité, garantie). Chaque page : titre et description uniques, URL canonique, Open Graph, fil d’Ariane, lien
  « Acheter sur la boutique ».
- Données structurées : `Product` + `Offer` (prix TTC, disponibilité réelle, état neuf), `BreadcrumbList`, `CollectionPage`.
  **Aucune note** (`aggregateRating`) n’est publiée tant qu’il n’existe pas de vrais avis vérifiés.
- `sitemap.xml` (57 adresses) et `robots.txt` (pages de compte et d’administration exclues) générés avec l’adresse réelle.
- La fiche produit de la boutique pointe sa balise canonique vers la page statique correspondante.
- L’action GitHub `Publier le site` régénère tout chaque jour et à chaque envoi, avec l’adresse du site (domaine
  personnalisé pris en compte automatiquement).

Contrôles exécutés : 57 pages, 0 titre en double, 57 URL canoniques distinctes, 0 bloc JSON-LD invalide.

## 2. Performance

Conditions : serveur local HTTP/2 + TLS + gzip (comme GitHub Pages), Chrome, chargements à froid, médiane de 3.
Mobile : 390 × 844, 4G lente simulée (150 ms, 1,6 Mbit/s), processeur ralenti 4×. Ordinateur : 40 ms, 10 Mbit/s.
« Avant » = site d’origine avec les mêmes bibliothèques servies localement (comparaison équitable). Détail brut :
`preuves/mesures-performance.txt`.

| Page | LCP avant | LCP après | CLS avant → après | TBT avant → après |
|---|---|---|---|---|
| Accueil, mobile | 2,48 s | 2,54 s | 0,011 → 0,015 | 640 → 904 ms |
| Fiche produit, mobile | 1,98 s | 1,88 s | 0 → 0,004 | 259 → 222 ms |
| Accueil, ordinateur | 1,94 s | 1,64 s | 0,003 → 0,003 | 31 → 110 ms |
| Fiche produit, ordinateur | 1,07 s | 1,09 s | 0,003 → 0,003 | 6 → 0 ms |

| Mesure | Avant | Après |
|---|---|---|
| Pire latence d’interaction (ajout au panier, panier, livraison), mobile ralenti | 176 ms | 104 ms |
| Calcul par image pendant un défilement de 6 000 px, mobile ralenti | ≈ 12,7 s cumulées, image la plus longue 229 ms | ≈ 2,3 s cumulées, image la plus longue 42 ms |
| Calcul de la boucle d’animation pendant les 5 s après chargement | 1 397 ms | 71 ms |
| Poids transféré (accueil) | 322 Ko | 330 Ko |

Ce qui a été fait :
- variable de défilement inutile supprimée (elle recalculait toute la page à chaque image) ; boucle d’animation qui ne
  mesure plus que les éléments visibles ; formateur de prix mis en cache ;
- nettoyage des textes de démonstration **avant** le premier affichage (plus de second rendu de la page) ;
- grande image de la fiche produit traitée en priorité ;
- pied de page réservé sous la ligne de flottaison pendant le chargement (pas de décalage), titre et image du hero
  visibles dès le premier affichage ;
- code historique ré-intégré dans `index.html` à la publication (une seule requête pour le code critique) ;
- polices et bibliothèque Supabase servies par le site (plus de connexions vers Google Fonts et jsDelivr).

Objectifs du cahier des charges (mesures réelles des visiteurs, 75ᵉ centile) : LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1.
En laboratoire, dans des conditions volontairement sévères : CLS et latence d’interaction tenus partout ; LCP tenu sur
ordinateur et sur la fiche produit mobile ; accueil mobile à la limite (2,54 s), comme avant la refonte. Le temps de
blocage de l’accueil mobile reste élevé : il vient surtout du rendu de l’accueil historique, très long (≈ 1 500 éléments
construits en une fois par le script). Piste suivante si les mesures réelles (PageSpeed Insights après mise en ligne) le
confirment : construire les sections sous la ligne de flottaison à l’approche du défilement.

## 3. Accessibilité

- Analyse automatique axe-core (règles WCAG 2.0/2.1 A et AA) sur 9 pages (accueil, fiche produit, boutique, panier,
  contact, CGV, connexion, page produit statique, rétractation) : **0 violation** (`preuves/tests-accessibilite-axe.txt`).
  Corrections faites pour y arriver : rouge des pastilles assombri (#D42530, contraste 5,1:1 avec le blanc), prix barrés
  et textes secondaires éclaircis, zone défilante du bandeau d’annonces corrigée (plus de zone déroulante inaccessible au
  clavier), tableau d’e-mails de la console défilable au clavier.
- Champs du panier : libellés visibles, `autocomplete` (nom, e-mail, adresse, code postal, ville, pays), champs requis.
- Focus clavier visible partout ; galerie produit au clavier (flèches) ; mouvements coupés si « réduire les animations ».
- Mobile : aucune page ne déborde horizontalement (accueil, boutique, fiche, panier, livraison, commande, contact,
  console d’administration — 8 onglets × ordinateur et mobile).

Limite : l’analyse automatique ne remplace pas un test avec lecteur d’écran (VoiceOver, TalkBack) — à faire lors de la
recette réelle.
