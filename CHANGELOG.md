# Journal des modifications — audit SEO et préparation Google (14/12/2026)

## Corrections bloquantes
- **Aucun lien explorable sur l'accueil** : la boutique fonctionne en routes « #/… », que Google ne
  traite pas comme des adresses distinctes. Googlebot n'avait donc aucun chemin vers les 56 pages
  indexables, seulement le sitemap. Ajout d'un bloc « plan du site » visible en bas d'accueil,
  avec 19 liens réels vers la boutique, les 12 rayons et les 6 pages d'information.
- **Deux balises canonical concurrentes** : `assets/js/legacy/15-ckjs.js` en ajoutait une seconde à
  l'exécution, construite sur `location.origin`. Quand Google en voit deux, il les ignore. Bloc retiré :
  la canonique du HTML servi, qui porte l'adresse réelle, est désormais seule.
- **`crypto.randomUUID is not a function`** (`assets/bot.js`) : cette fonction n'existe que dans un
  contexte sécurisé (HTTPS ou localhost). En HTTP simple — l'état actuel du domaine — l'appel levait
  une exception qui interrompait tout l'assistant. Repli ajouté sur `crypto.getRandomValues`, puis
  sur `Math.random`, avec un identifiant conforme RFC 4122 v4.

## Balises et contenu
- Accueil : titre et description réécrits autour de « boutique PlayStation » et « acheter une PS5 neuve ».
- Fautes d'accord dans les titres générés (« Consoles PS5 neufs », « 1 références ») : l'adjectif a été
  retiré du titre et l'état neuf affirmé dans la description, où la phrase est autonome.
- Hiérarchie des titres : sur les 13 pages de liste, le nom du produit passe de H3 à H2.
- 66 pages vérifiées : un seul H1 par page, titres et descriptions uniques et dans les limites
  d'affichage de Google, canonique partout, aucune image sans texte alternatif.

## Données structurées
- Accueil : ajout de `OnlineStore`, `WebSite` et `WebPage` (moyens de paiement, zones livrées,
  politique de retour, contact), là où il n'y en avait aucune.
- Six pages d'information : ajout de `WebPage` et `BreadcrumbList`.
- Fiche produit en mode application : alignée sur la version statique (marque, `priceValidUntil`,
  `shippingDetails`, `hasMerchantReturnPolicy`). Les deux disent désormais la même chose.

## Exploration et indexation
- `robots.txt` : ajout des pages privées qui manquaient (connexion, inscription, mot de passe oublié).
- `sitemap.xml` : 57 adresses, toutes indexables et correspondant exactement aux canoniques,
  aucune adresse privée ; ajout de `changefreq`.
- `404.html` créé : GitHub Pages le sert pour toute adresse inconnue. Chemins absolus (il est servi
  depuis n'importe quel niveau), 19 liens de rattrapage, `noindex,follow`.
- Préconnexion au domaine des images produit (gain sur le LCP).
- Le contrôle avant publication du workflow vérifie maintenant la présence et la cohérence du sitemap,
  du robots.txt, de la page 404, de la canonique, du plan du site et des données structurées.

## Tests réellement effectués
- 66 pages HTML analysées : aucune anomalie restante sur les 12 critères contrôlés.
- 0 lien interne cassé sur l'ensemble du dépôt.
- 15 routes de l'application vérifiées : rendu correct, une seule canonique chacune, zéro erreur console.
- Parcours d'achat : ajout au panier, panier, étape « Livraison et paiement », case CGV présente.
- Pages statiques servies en HTTP : 200 attendu partout, 404 sur une adresse inconnue.
- Absence de débordement horizontal en 375 px et en 1065 px sur 13 pages.
- Contenu lu sans JavaScript sur l'accueil : 1 017 caractères, 19 liens, 1 H1, 3 H2, données structurées.

---

# Journal des modifications — passe finale avant mise en ligne (14/12/2026)

## Produits : analyse des 37 fiches
- **Produits sombres invisibles** : une manette noire sur fond violet sombre ne se voyait pas.
  La luminosité moyenne de chaque photo est désormais mesurée au chargement (images servies avec
  CORS, donc mesurables) et le fond de la vignette s'éclaircit automatiquement sous le seuil.
  Concerne notamment GTA VI Black, Midnight Black, Cobalt Blue, PULSE Elite Black, le casque PULSE.
- **Bloc vert « livraison » égaré** : il était inséré à côté de la colonne d'achat au lieu d'être
  dedans, et répétait une date déjà affichée. Il n'apparaît plus que si l'information manque.
- **Triple répétition des garanties** sur chaque fiche (sous la galerie, dans la colonne, en liste) :
  une seule reste, dans la colonne d'achat.
- **Erreur JavaScript** dans l'enrichissement des fiches (variable hors portée) : corrigée.
- Les 37 fiches ont été parcourues automatiquement en 375 px et en 1280 px : aucun texte invisible,
  coupé ou débordant, aucun défaut de contraste, aucune image cassée.

## Contenu critique toujours lisible
- Prix, bouton d'achat, titre, galerie, panier et tunnel de commande ne dépendent plus d'aucune
  animation d'entrée : même si un script échoue, ils restent visibles.

## Répétitions supprimées
- Les mêmes promesses apparaissaient jusqu'à 13 fois sur l'accueil. Les bandeaux défilants annoncent
  désormais le catalogue, les puces sous les promotions ont été retirées, les six engagements ne sont
  plus répétés dans « Pourquoi nous ». Comptage après correction : 6, 5, 5 et 4 occurrences.

## Mise en forme
- « Bien choisir, sans se tromper » : en-tête du guide recentré, soulignement compris.
- Cartes de texte (« Pourquoi nous », guide, questions fréquentes) : halo d'angle, liseré qui
  s'allume au survol, léger soulèvement — au lieu d'un simple rectangle.
- Compte à rebours du panier : chiffres centrés dans leur pastille.
- Halos du guide : dégradés radiaux au lieu de disques floutés rognés, qui dessinaient une ligne
  horizontale franche au-dessus de la section.
- Bouton flottant « Retour » supprimé : il chevauchait le titre du produit et la barre d'achat.

## Fluidité
- Une centaine d'éléments animaient en continu. Les 52 glyphes qui tournaient dans les bandeaux sont
  figés, les étincelles sont réduites de moitié sur téléphone, les pastilles pulsent en opacité
  (composée par le GPU) au lieu d'une ombre portée, et les halos du guide n'ont plus de flou à 70 px.
  Il reste neuf éléments animés visibles à l'écran.
- `scroll-behavior: smooth` appliqué à toute la page animait aussi le retour en haut à chaque
  changement de page, soit plus de 9 000 px parcourus sur l'accueil : le retour est redevenu immédiat,
  les carrousels gardent leur défilement doux.
- Numéros de version des feuilles et des scripts mis à jour : un visiteur déjà venu recevra bien la
  nouvelle version et non celle de son cache.

---

# Journal des modifications — reprise du 14/12/2026 (après-midi)

## Corrections d'affichage
- **Guide d'achat invisible** : son titre, ses garanties et ses cartes dépendaient d'animations CSS qui
  restaient figées à 0 % tant que le bloc n'avait jamais été peint à l'écran. Les apparitions passent en
  transitions, qui ne peuvent pas se bloquer.
- **Filet de sécurité général** : un script surveille les six systèmes d'apparition du site (`[data-g]`,
  `[data-x]`, `.rv`, `.rvx`, `.bx`, `.cd-reveal`) et rend visible tout bloc entré dans l'écran dont la classe
  d'apparition manque. Les blocs déjà apparus sont marqués pour ne plus être masqués lors d'un re-rendu.
- **Section à fond blanc sur la page Promotions** : un fond de zone réglé dans la console s'appliquait aux
  blocs imbriqués. Toute zone à fond configuré reste désormais dans le dégradé continu.
- **Fiche produit** : disponibilité annoncée une seule fois, bloc stock en ambre et bloc offre en violet
  (plus trois pavés rouges d'affilée), colonne d'achat aérée, bouton flottant « Retour » masqué sur grand
  écran et repositionné sur mobile.

## Mise en valeur commerciale
- Les cartes **en promotion** portent un liseré rouge, un bandeau supérieur dégradé, un badge de remise
  plus lisible et une étiquette « ↓ Tu économises X € ».
- Les cartes **en stock limité** portent un liseré ambre et une pastille « Plus que N » avec point pulsant.
- Les produits **épuisés** reculent (opacité et désaturation) au lieu d'attirer l'œil.

## Pied de page
- Refait en trois bandes : identité + inscription à la lettre d'information, quatre colonnes de liens de
  même largeur, puis moyens de paiement et mentions légales sur une seule ligne.
- La bande de réassurance en double a été retirée, ainsi que la section newsletter de l'accueil : chaque
  information n'apparaît plus qu'une fois.

## Vérifications
- Onze routes contrôlées en 375 px et en 1280 px : aucun débordement horizontal, aucun défaut de contraste
  (AA), aucun bloc resté invisible après parcours complet de la page.

---

# Journal des modifications — refonte visuelle « Nuit violette » (14/12/2026)

## Identité visuelle
- Palette entièrement rebâtie : fond graphite quasi noir, **textes blancs** dominants, **violet** en accent
  (#8B5CF6 · #7C3AED · #9333EA) et **rouge** réservé aux promotions et aux urgences (#D11A42 · #FF4D6D).
  Plus aucune teinte bleue dans les feuilles de style, les scripts ni les pages générées (contrôle automatisé).
- Les teintes pilotées par la donnée produit (`--h`) sont ramenées dans la gamme violette : plus de halo bleu
  sur les vignettes, la galerie ou les miniatures.
- Favicon, `theme-color` et pages indexables alignés sur la charte.

## Mise en page
- **Aucun trait ni cadre entre les sections** : un seul dégradé continu, animé par la progression du défilement
  (`--cd-p`, piloté par `assets/js/cd-ui.js`), plus un voile de grain léger.
- En-têtes de boutique, de promotions et de guide sortis de leurs encadrés ; titres et soulignements alignés
  sur la même verticale partout.
- Pied de page reconstruit : bande de réassurance, trois colonnes de liens, bloc service client, moyens de
  paiement, mentions légales resserrées (capital social retiré, SIRET conservé).

## Page d'accueil
- Recomposée en **dix blocs hiérarchisés** au lieu d'une vingtaine de rayons empilés.
- Ouverture réécrite : promesse de livraison, deux appels à l'action, preuves factuelles, stock réel en direct.
- Bandeaux défilants rétablis entre l'ouverture et les rayons (promesses + promotions en cours).
- « Nos rayons » refait : huit vignettes à emoji de couleur, description détaillée, nombre de produits,
  prix d'appel et remise maximale.
- Rayons du catalogue regroupés dans **une seule section à onglets** (navigation clavier complète).
- « Pourquoi nous » : quatre chiffres animés + six raisons à emoji + les six engagements.

## Textes
- Titres, sous-titres et appels à l'action réécrits pour la conversion, avec migration automatique des
  contenus déjà enregistrés (`assets/js/legacy/19-copy.js`).
- Retrait des allégations invérifiables (« revendeur n°1 ») au profit de faits vérifiables.
- Catégories, boutique et fiches produit enrichies : usage, contenu, compatibilité, délais, garantie, retours.

## Parcours d'achat
- Tunnel **raccourci à deux étapes** avant Stripe : « Mon panier » puis « Livraison et paiement »
  (adresse, moyens de paiement et acceptation des CGV sur la même page).
- Validation des champs obligatoires avant déclenchement du paiement ; une seule case à cocher, celle imposée
  par la vente à distance.
- Fiche produit : date de livraison estimée en jours ouvrables, barre d'achat collante sur mobile,
  bloc de réassurance (neuf, garantie, rétractation, paiement).

## Corrections
- **Photos produits** : elles n'attendent plus l'aboutissement du recadrage automatique pour s'afficher
  (cartes vides au défilement) et ne subissent plus de balancement qui les décentrait.
- **Catalogue invisible** : l'animation d'entrée des onglets restait figée à 0 % hors écran ; elle n'est plus
  jouée qu'au changement d'onglet.
- Chorégraphie des rails adoucie : plus d'opacité descendue à 0,1 ni d'échelle à 0,84 pendant le défilement.
- Contrastes repassés au-dessus des seuils AA (bouton « Ajouté », onglet actif, pastille du panier,
  badges de pack, flèches de carrousel, séparateurs des bandeaux).
- Page de la FAQ et autres pages hors accueil : fonds clairs hérités supprimés, titres de nouveau lisibles.
- Logo réel de la boutique sur les pages de compte (`assets/logo.webp`).

## Référencement
- Bascule complète sur **https://consoledepot.fr/** : canoniques, Open Graph, sitemap, robots.txt,
  données structurées, générateur et chaîne de publication. Ajout du fichier `CNAME`.
- Données structurées produit enrichies : marque, `priceValidUntil`, `shippingDetails`, `hasMerchantReturnPolicy`.
- Identité de boutique (`OnlineStore`) sur la boutique et les catégories, `changefreq` dans le sitemap.
- Titres et descriptions des pages générées ramenés dans les limites d'affichage de Google ; préconnexion au
  stockage des images.

## Outils
- `tools/inline-legacy.py` — équivalent Python de `tools/inline-legacy.mjs`, pour assembler `index.html`
  sur une machine sans Node.

---

# Journal des modifications — refonte CONSOL DÉPÔT (13–14/12/2026)

## Ajouté
- `assets/css/cd-ds.css` — design system PlayStation (couleurs, composants, scènes de l’accueil, mouvement accessible).
- `assets/js/cd-app.js` — couche de refonte de la boutique : panier conservé 30 jours, commande `place_order` + paiement v2
  avec jeton, page de commande `#/commande/<numéro>?t=<jeton>` lue sur le serveur, avis réels, champs de formulaire
  accessibles, données structurées, studio de l’accueil, formulaires contact/newsletter reliés, rétractation en ligne
  (`#/retractation`, bloc sur la page de commande, liens en pied de page), identité vérifiée dans le pied de page.
- `assets/js/cd-clean.js` — retire les textes de démonstration du contenu avant le premier affichage.
- `admin.html`, `assets/js/cd-admin.js`, `assets/css/cd-admin.css` — console : tableau de bord, commandes (suivi
  transporteur), e-mails, paiement test 0,50 €, studio, avis, messages et rétractations, réglages.
- `assets/vendor/supabase-2.45.4.js`, `assets/fonts/`, `assets/css/fonts.css` — bibliothèque et polices hébergées localement.
- `boutique/`, `categorie/`, `produit/`, `info/`, `sitemap.xml`, `robots.txt`, `content.json`, `.nojekyll` — pages indexables
  générées, `tools/build-seo.mjs`, `assets/css/cd-seo.css`.
- `index.src.html` + `tools/inline-legacy.mjs` — source de la page d’accueil ; `index.html` est assemblé à partir d’elle.
- `.github/workflows/pages.yml` — publication GitHub Pages avec régénération quotidienne des pages SEO.
- `supabase/migrations/` (étapes 1 à 8), `supabase/functions/email-worker`, `supabase/functions/admin-tools`,
  `supabase/baseline/`, `supabase/tests/`, `supabase/retour-arriere/`, `docs/`.

## Modifié (code existant)
- `index.html` — code inline découpé en fichiers sources (`assets/css/legacy-head.css`, `assets/css/legacy-body.css`,
  `assets/js/legacy/01…18-*.js`, ordre d’origine conservé) puis ré-intégré à la publication ; adresse `VOTRE-DOMAINE.fr`
  remplacée ; bibliothèque Supabase et Google Fonts servies par le site ; `theme-color` #101827 ; chargement de
  `cd-clean.js`, `cd-ds.css`, `cd-app.js`.
- `assets/js/legacy/01-core.js` — retrait de la mention « Site de démonstration… paiement simulé » ; texte de l’étape
  Paiement (moyens réellement actifs, sans PayPal) ; « Simuler le paiement » → « Paiement en ligne indisponible » ;
  « Stock (démo) » → « Stock disponible » ; CGV par défaut sans PayPal ; formateur de prix mis en cache ; suppression de
  la variable de défilement `--p` inutilisée (recalcul complet de la page à chaque image) ; grande image de la fiche
  produit traitée en priorité.
- `assets/js/legacy/09-part.js` — boucle d’animation (bandeau défilant, rails) : listes en cache, visibilité par
  IntersectionObserver, lectures groupées avant écritures, aucun calcul quand rien n’est visible (rendu identique).
- `assets/js/legacy/16-cbjs.js` — réponses du chatbot sur le paiement alignées sur les moyens actifs (sans PayPal).
- `assets/boost.js` — logos et textes de paiement sans PayPal ; texte « paiement bientôt disponible ».
- Pages de compte (`connexion.html`, `inscription.html`, `mon-compte.html`, `mot-de-passe-oublie.html`,
  `nouveau-mot-de-passe.html`, `confirmation.html`, `admin-connexion.html`) — design system, bibliothèque et polices locales.
- `supabase/functions/create-checkout`, `supabase/functions/stripe-webhook` — réécrites (voir `docs/03-…`) ; anciennes
  versions conservées dans `supabase/retour-arriere/fonctions-avant-refonte/`.

## Retiré
- Avis clients fictifs, FAQ de démonstration, mentions « paiement simulé » (au chargement, et dans la base par l’étape 7).
- Annonces PayPal (non disponible sur le compte Stripe).


---

# Correctifs animations, carrousels, favicon et paiement test — 14/12/2026

- **Animations d'apparition** : ajout d'un repli fiable lorsque `IntersectionObserver` n'est pas disponible ou lorsque la préférence système demande une réduction des mouvements. Le contenu est alors immédiatement visible au lieu de rester en attente d'une animation.
- **Carrousels** : défilement horizontal avec accrochage par carte, commandes précédent/suivant visibles aussi sur mobile, défilement calculé à partir de la largeur réelle des cartes et respect de la préférence de réduction des mouvements.
- **Favicon** : remplacement de l'icône SVG générique par le logo CONSOL DÉPÔT fourni (`assets/logo.webp`), décliné en ICO, PNG 16/32/192 px et icône Apple 180 px. Références ajoutées aux pages HTML, y compris les fiches produit.
- **Paiement test admin** : contrôle préalable de la clé Stripe TEST et du produit privé, création du webhook TEST si nécessaire, validation de l'e-mail, URL de retour construite proprement et messages d'erreur détaillés pour les principaux cas (clé absente/invalide, droits admin, URL refusée, commande absente).
- **Contrôles effectués sur le paquet** : `node --check` réussi sur les trois scripts JavaScript modifiés ; présence des favicons et liens vérifiée sur l'accueil, la console admin et une fiche produit.
- **Limite de recette** : aucun paiement Stripe réel/test n'a été lancé depuis cette session. Le fonctionnement final dépend des secrets Stripe TEST, du déploiement des fonctions Edge et de la configuration Supabase de production.
