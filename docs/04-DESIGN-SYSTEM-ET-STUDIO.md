# Design system « PlayStation » et studio visuel

Fichier de référence : `assets/css/cd-ds.css` (chargé en dernier, il prend le pas sur les couches historiques v9…v20).
Les variables historiques (`--ps`, `--red`, `--void`…) sont redirigées vers ces couleurs : tout l’ancien code suit la palette.

## 1. Couleurs

| Rôle | Variable | Valeur | Usage |
|---|---|---|---|
| Bleu principal | `--cd-blue` | #1269FF | boutons d’action, liens, focus, halos |
| Bleus dérivés | `--cd-blue-600/700/300/200` | #0E57D9 · #0A43AB · #5C97FF · #A8C5FF | survols, textes bleus sur fond sombre |
| Rouge | `--cd-red` | #E52B36 (aplat texte blanc : #D42530, contraste 5,1:1) | **uniquement** promotions, réductions, stock faible |
| Rouge texte | `--cd-red-text` | #FF6B74 | texte rouge sur fond sombre |
| Nuit | `--cd-night` / `-2` / `-3` | #101827 · #0B1220 · #070C17 | fonds |
| Glace | `--cd-ice` / `-2` | #DCE8FF · #EEF4FF | fonds clairs, textes d’accent |
| Textes | `--cd-text` / `-2` / `-3` | #F2F6FF · #BDCBE6 · #93A6C8 | titre / courant / secondaire (tous ≥ 4,5:1 sur les fonds) |
| États | `--cd-ok` / `--cd-warn` / `--cd-info` | #34C77B · #F5A524 · #5C97FF | payé, en attente, information |

Règles : pas de rupture de fond entre sections de l’accueil (dégradé continu nuit → bleu nuit), pas d’aplat rouge plein
écran, contrastes AA vérifiés automatiquement (axe-core, 0 violation sur 9 pages).

## 2. Typographie, formes, ombres

- Titres : Barlow Condensed 700/800 (capitales) ; texte : Manrope 400–800. Polices hébergées sur le site
  (`assets/fonts/`, licence SIL OFL incluse), `font-display: swap`.
- Rayons : 10 · 16 · 22 · 30 px. Ombres : `--cd-sh-1`, `--cd-sh-2`, halo bleu `--cd-glow`.
- Focus clavier visible partout : double anneau bleu `--cd-focus`.

## 3. Composants

Boutons (`.btn`, `.btn.ghost`, puces `.chip`), champs (`.field` + libellés visibles + `autocomplete`), cartes produit
(`article.pc`, visuel de remplacement `.cd-nophoto` quand la photo manque), blocs de paiement (`.cd-paybox`, `.cd-method`),
étapes du panier, page de commande (`.cd-order`, `.cd-hero` payé / en attente / échec, `.cd-timeline`), avis vérifiés
(`.cd-rev`, badge « Achat vérifié »), alertes (`.cd-alert`, `.cd-note`), console d’administration (`cd-admin.css`), pages
statiques SEO (`cd-seo.css`).

## 4. Mouvement

- Uniquement `transform` et `opacity` (pas d’animation de taille ou de position qui recalculerait la page).
- Apparitions au défilement : `.cd-reveal` (fondu + léger déplacement), `.cd-mask` (révélation par masque).
- Hero : entrée par déplacement seul (le titre et l’image sont visibles dès le premier affichage), parallaxe légère
  limitée à l’écran visible.
- `prefers-reduced-motion: reduce` : toutes ces animations sont coupées.
- Boucle d’animation historique (bandeau défilant, rails de produits) optimisée : elle ne mesure plus la page à chaque
  image et ne travaille que pour les éléments visibles (rendu identique, ≈ 85 % de calcul en moins pendant le défilement).

## 5. Studio visuel (console → « Studio »)

- **Sections de l’accueil** : ordre (flèches) et affichage (masquer/afficher) de : Ouverture (hero), Bande de garanties,
  Univers / catégories, Promotions, Meilleures ventes, Presque épuisés, Consoles, Packs, Manettes, Casques, Accessoires,
  Pourquoi nous choisir, Engagements, Avis clients (réels uniquement), Guide d’achat, Questions fréquentes,
  Dernier appel à l’action, Newsletter.
- **Scènes ajoutées** : titre, texte, bouton (lien interne `#/…` ou `https://`), image ordinateur, image mobile, vidéo muette
  en boucle (chargée seulement à l’approche), position après une section choisie.
- **Fonds** limités à la palette : Bleu nuit, Halo bleu, Bleu glacé, Accent promotion (rouge discret).
- **Animations** prédéfinies : Fondu, Révélation par masque, Profondeur légère, Aucune.
- **Fichiers** : JPEG, PNG, WebP, AVIF (≤ 8 Mo, ≥ 800 px de large) ; MP4, WebM (≤ 45 Mo) — contrôlés dans la console
  puis par le stockage Supabase (types autorisés, 50 Mo max). Aucun HTML libre n’est accepté ; les liens sont filtrés.
- **Brouillon / aperçu / publication** : « Enregistrer le brouillon » (invisible des clients) → « Prévisualiser le
  brouillon » (ouvre l’accueil avec `?apercu=studio`, bandeau d’aperçu) → « Publier sur le site » (confirmation demandée).
