# Corrections (décembre 2026)

1. Mettre tous ces fichiers sur GitHub (remplacer ceux existants, ajouter `optimiser-images.html`).
2. Se connecter en admin (admin-connexion.html), puis ouvrir `optimiser-images.html` et toucher « Analyser puis alléger ».
   Laisser la page ouverte jusqu'à « Terminé ✓ ». Une sauvegarde `backup-…` est créée dans la table site_content.
3. Recharger la boutique. Si tout est bon, revenir sur la page et toucher « Supprimer les anciens fichiers ».

Changements de code :
- assets/cloud.js : les images sont réduites (1600 px max, WebP / JPEG / PNG réduit) avant envoi à Supabase ; envois 2 par 2.
- index.html : cadrage automatique limité à 1200 px ; les cartes produit utilisent la vignette (`thumb`) tant qu'elle correspond à la 1re photo.
- assets/boost.js : le logo ramène toujours à l'accueil.
- optimiser-images.html (nouveau) : allège les images déjà en ligne et crée les vignettes.
