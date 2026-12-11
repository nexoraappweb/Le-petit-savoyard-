// Génère le site avec le bon chemin GitHub Pages, puis le copie À LA RACINE du dépôt
// (GitHub Pages en mode « Deploy from a branch / root » exige un index.html à la racine).
import {spawnSync} from 'node:child_process';
import {cpSync,readdirSync,writeFileSync,rmSync,existsSync} from 'node:fs';

const env={...process.env,
  BASE_PATH:process.env.BASE_PATH??'/Le-petit-savoyard-',   // = nom exact du dépôt GitHub
  SITE_URL:process.env.SITE_URL??'https://nexoraappweb.github.io'}; // = https://<compte>.github.io

const r=spawnSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit',env});
if(r.status!==0)process.exit(r.status);

// Nettoie les anciens dossiers générés à la racine, puis recopie dist/ à la racine.
for(const d of ['assets','img','boutique','categories','produit','promotions','contact'])rmSync(d,{recursive:true,force:true});
for(const n of readdirSync('dist'))cpSync('dist/'+n,n,{recursive:true});
writeFileSync('.nojekyll','');   // empêche GitHub de retraiter le site avec Jekyll
console.log('Site copié à la racine. Base :',env.BASE_PATH||'(aucune)');
