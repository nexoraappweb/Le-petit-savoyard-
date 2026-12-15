#!/usr/bin/env node
// CONSOL DÉPÔT — Assemblage de production : réintègre le code historique (assets/js/legacy/*.js, assets/css/legacy-*.css)
// directement dans index.html, comme sur le site d'origine. Une seule requête pour tout le code critique : la page
// s'affiche plus tôt sur mobile. Chaque script reste un élément <script> distinct (une erreur dans l'un n'arrête pas les autres).
// Les fichiers sources restent la référence à modifier ; ce script produit la version publiée.
// Usage : node tools/inline-legacy.mjs <index.html source> <index.html de sortie>
import fs from "node:fs";
import path from "node:path";
const [src, out] = [process.argv[2], process.argv[3]];
if (!src || !out) throw new Error("Usage : node tools/inline-legacy.mjs index.html sortie/index.html");
const root = path.dirname(path.resolve(src));
let html = fs.readFileSync(src, "utf8"), n = 0;
const read = (rel) => fs.readFileSync(path.join(root, rel.split("?")[0]), "utf8");
// Feuilles de style historiques
html = html.replace(/<link rel="stylesheet" href="(assets\/css\/legacy-(?:head|body)\.css)">/g, (_, rel) => { n++; return `<style data-src="${rel}">\n${read(rel).replace(/<\/style/gi, "<\\/style")}\n</style>`; });
// Scripts historiques (classiques, synchrones, dans le même ordre)
html = html.replace(/<script src="(assets\/js\/legacy\/[0-9]{2}-[a-z0-9-]+\.js)"><\/script>/g, (_, rel) => {
  n++; const code = read(rel);
  if (/<\/script/i.test(code)) throw new Error(`${rel} contient "</script" : intégration impossible`);
  return `<script data-src="${rel}">\n${code}\n</script>`;
});
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, html);
console.log(`index.html assemblé : ${n} fichiers intégrés, ${Math.round(html.length / 1024)} Ko`);
