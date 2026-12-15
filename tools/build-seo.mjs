#!/usr/bin/env node
// CONSOL DÉPÔT — Génération des pages indexables et des fichiers SEO (refonte 2026-12)
// Les routes de la boutique (#/produit/…) ne sont pas indexables par Google. Ce script génère, à partir du catalogue
// publié dans Supabase, des pages statiques réelles : /boutique/, /categorie/<slug>/, /produit/<id>/, /info/<page>/,
// ainsi que sitemap.xml, robots.txt et les URL absolues de index.html (canonical, Open Graph).
// Usage :
//   node tools/build-seo.mjs --site-url https://www.mondomaine.fr/            (catalogue lu en direct dans Supabase)
//   node tools/build-seo.mjs --site-url https://… --content chemin/content.json (catalogue local, hors ligne)
// Sans --site-url : variable SITE_URL, puis réglage « site_url » de Supabase.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const cfgTxt = fs.readFileSync(path.join(ROOT, "assets/config.js"), "utf8");
const SUPABASE_URL = /SUPABASE_URL:\s*'([^']+)'/.exec(cfgTxt)?.[1];
const ANON = /SUPABASE_ANON_KEY:\s*'([^']+)'/.exec(cfgTxt)?.[1];

async function fetchKey(key) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/site_content?select=value&key=eq.${key}`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  return (await r.json())[0]?.value ?? null;
}
const content = arg("--content") ? JSON.parse(fs.readFileSync(arg("--content"), "utf8")) : await fetchKey("content");
if (!content?.products?.length) throw new Error("Catalogue introuvable : rien n'est généré.");
let settings = null;
try { settings = arg("--settings") ? JSON.parse(fs.readFileSync(arg("--settings"), "utf8")) : await fetchKey("settings"); } catch { settings = null; }
let SITE = arg("--site-url") || process.env.SITE_URL || settings?.site_url;
if (!SITE || !/^https:\/\/[^\s"'<>]+$/.test(SITE)) throw new Error("URL du site manquante ou invalide (https://…/)");
SITE = SITE.replace(/\/?$/, "/");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => Number(n).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }).replace(/\u202f/g, "\u00a0");
const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const T = content.texts || {};
const company = { name: "CONSOL DÉPÔT", ...(settings?.company || {}) };
const today = new Date().toISOString().slice(0, 10);
const products = content.products.filter((p) => p && p.id && p.name && Number(p.price) > 0);
const famLabel = { Consoles: "Consoles PS5", Accessoires: "Accessoires PlayStation", Bundles: "Packs et bundles" };

function md(t) { // format des textes de l'admin : « ## titre », « - puce », « **gras** »
  const out = []; let list = false;
  for (const raw of String(t || "").split("\n")) {
    const l = raw.trim();
    const inline = (x) => esc(x).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/([\w.+-]+@[\w-]+\.[\w.-]+)/g, '<a href="mailto:$1">$1</a>');
    if (/^- /.test(l)) { if (!list) { out.push("<ul>"); list = true; } out.push(`<li>${inline(l.slice(2))}</li>`); continue; }
    if (list) { out.push("</ul>"); list = false; }
    if (/^## /.test(l)) out.push(`<h2>${inline(l.slice(3))}</h2>`); else if (l) out.push(`<p>${inline(l)}</p>`);
  }
  if (list) out.push("</ul>");
  return out.join("\n");
}

function page({ rel, title, description, canonical, body, jsonld, ogImage, noindex }) {
  const up = "../".repeat(rel);
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<meta name="robots" content="${noindex ? "noindex,follow" : "index,follow,max-image-preview:large"}"><link rel="canonical" href="${esc(canonical)}">
<meta name="theme-color" content="#0A0A0E"><meta property="og:type" content="website"><meta property="og:site_name" content="CONSOL DÉPÔT"><meta property="og:locale" content="fr_FR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage || SITE + "assets/og-image.png")}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="48x48" href="/assets/favicon-48.png"><link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png"><link rel="icon" type="image/png" sizes="192x192" href="/assets/favicon-192.png"><link rel="apple-touch-icon" sizes="180x180" href="/assets/favicon-180.png">
<link rel="stylesheet" href="${up}assets/css/fonts.css"><link rel="stylesheet" href="${up}assets/css/cd-ds.css"><link rel="stylesheet" href="${up}assets/css/cd-seo.css">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : ""}
</head><body class="cd-seo">
<header class="seo-hd"><a class="seo-logo" href="${up}index.html">CONSOL <span>DÉPÔT</span></a><nav aria-label="Navigation principale"><a href="${up}boutique/">Boutique</a><a href="${up}index.html#/offres">Offres</a><a href="${up}index.html#/panier">Panier</a></nav></header>
<main class="seo-main">${body}</main>
<footer class="seo-ft"><nav aria-label="Informations"><a href="${up}info/cgv/">CGV</a><a href="${up}info/livraison/">Livraison</a><a href="${up}info/retours/">Retours</a><a href="${up}info/mentions-legales/">Mentions légales</a><a href="${up}info/confidentialite/">Confidentialité</a><a href="${up}index.html#/retractation">Renoncer au contrat</a><a href="${up}index.html#/contact">Contact</a></nav>
<p>${esc(T["Pied de page"] || "Revendeur PlayStation indépendant, non affilié à Sony.")}</p></footer>
</body></html>
`;
}

function card(p, up) {
  const img = (p.images || []).find((u) => /^https:\/\//.test(u)) || (p.thumb && /^https:\/\//.test(p.thumb) ? p.thumb : "");
  return `<article class="seo-card"><a href="${up}produit/${encodeURIComponent(p.id)}/">${img ? `<img src="${esc(img)}" alt="${esc(p.name)}" loading="lazy" decoding="async" width="600" height="600">` : '<span class="seo-noimg" aria-hidden="true"></span>'}
<h2 class="seo-cardt">${esc(p.name)}</h2></a><p class="seo-price">${eur(p.price)}${Number(p.was) > Number(p.price) ? ` <s>${eur(p.was)}</s>` : ""}</p>
<p class="seo-stock">${Number(p.stock) > 0 ? "En stock" : "Épuisé"}</p></article>`;
}

// Bandeau de réassurance repris sur toutes les pages indexables (informations réelles, utiles au client et au référencement)
const ASSURE = `<ul class="seo-assure">
<li><b>Expédié sous 24 h ouvrées</b><span>Livraison suivie : 48 à 72 h ouvrables en France, 3 à 7 jours ouvrables dans l’Union européenne.</span></li>
<li><b>100 % neuf et scellé</b><span>Ni occasion ni reconditionné, couvert par la garantie légale de conformité de 2 ans.</span></li>
<li><b>14 jours pour changer d’avis</b><span>Rétractation sans justification, frais de retour à notre charge, remboursement sous 14 jours.</span></li>
<li><b>Paiement sécurisé</b><span>Carte bancaire, Apple Pay ou Klarna via Stripe. Prix TTC, aucun frais caché.</span></li>
</ul>`;
// Livraison et retours décrits pour Google (fiches produits enrichies)
const SHIPPING = { "@type": "OfferShippingDetails",
  shippingRate: { "@type": "MonetaryAmount", value: "0", currency: "EUR" },
  shippingDestination: { "@type": "DefinedRegion", addressCountry: "FR" },
  deliveryTime: { "@type": "ShippingDeliveryTime",
    handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" },
    transitTime: { "@type": "QuantitativeValue", minValue: 2, maxValue: 3, unitCode: "DAY" } } };
const RETURNS = { "@type": "MerchantReturnPolicy", applicableCountry: "FR",
  returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  merchantReturnDays: 14, returnMethod: "https://schema.org/ReturnByMail",
  returnFees: "https://schema.org/FreeReturn" };
const STORE = { "@type": "OnlineStore", "@id": SITE + "#boutique", name: company.name, url: SITE,
  logo: SITE + "assets/og-image.png", image: SITE + "assets/og-image.png",
  description: "Boutique spécialisée PlayStation : consoles PS5, manettes DualSense, casques, SSD, PS VR2, façades, jeux et packs 100 % neufs.",
  areaServed: ["FR", "BE", "LU", "DE", "ES", "IT", "PT"], currenciesAccepted: "EUR",
  paymentAccepted: "Carte bancaire, Visa, Mastercard, Apple Pay, Klarna",
  hasMerchantReturnPolicy: RETURNS,
  ...(company.email ? { email: company.email } : {}),
  ...(company.phone ? { telephone: company.phone } : {}) };

// Accroche de catégorie : une phrase utile au client (et au référencement), pas un simple titre répété
const CAT_LEAD = {
  "Consoles PS5": "PS5 Standard, Slim, Digital Edition et PS5 Pro, toutes neuves et scellées, manette DualSense incluse.",
  "Consoles": "PS5 Standard, Slim, Digital Edition et PS5 Pro, toutes neuves et scellées, manette DualSense incluse.",
  "Manettes DualSense": "Retour haptique, gâchettes adaptatives et micro intégré : coloris classiques, éditions limitées et DualSense Edge.",
  "Manettes édition limitée": "Les coloris et séries limitées DualSense, neufs et scellés, en quantités réduites.",
  "Casques": "PULSE 3D, PULSE Elite et PULSE Explore : audio 3D Tempest, micro antibruit et autonomie sans fil.",
  "Stockage SSD": "SSD NVMe compatibles PS5, installés en moins de cinq minutes, pour garder tous tes jeux installés.",
  "Réalité virtuelle PS VR2": "Casque PS VR2, manettes Sense et packs jeux : OLED 4K HDR, suivi oculaire et retour haptique.",
  "Façades PS5": "Façades de rechange officielles pour changer le look de ta PS5 en quelques secondes.",
  "Accessoires PlayStation": "Stations de charge, supports, télécommandes et stockage : tout ce qui complète le setup PS5.",
  "Accessoires": "Stations de charge, supports, télécommandes et stockage : tout ce qui complète le setup PS5.",
  "Packs et bundles": "Console, manette, casque et jeux réunis dans un seul colis, à un prix inférieur à l’achat séparé.",
  "Bundles": "Console, manette, casque et jeux réunis dans un seul colis, à un prix inférieur à l’achat séparé.",
  "PlayStation Portal": "Le lecteur à distance PlayStation Portal pour jouer à tes jeux PS5 en streaming, écran 8 pouces.",
  "Jeux": "Les sorties et les incontournables PS5, neufs et sous blister, expédiés avec le reste de ta commande.",
};
const catLead = (name, list) => CAT_LEAD[name] || `${name} : ${list.length} référence(s) 100 % neuves, garanties 2 ans et expédiées sous 24 h ouvrées.`;

const out = new Map(); // chemin -> contenu
const urls = [{ loc: SITE, pri: "1.0" }];
const cats = new Map();
for (const p of products) for (const c of new Set([p.family, p.cat].filter(Boolean))) { if (!cats.has(c)) cats.set(c, []); cats.get(c).push(p); }

// Boutique
out.set("boutique/index.html", page({ rel: 1, title: "Boutique PlayStation : PS5, manettes, casques | CONSOL DÉPÔT",
  description: `${products.length} produits PlayStation neufs : consoles PS5, manettes DualSense, casques, SSD, PS VR2 et packs. Prix TTC, garantie légale 2 ans.`,
  canonical: SITE + "boutique/",
  body: `<nav class="seo-crumb" aria-label="Fil d’Ariane"><a href="../index.html">Accueil</a> › Boutique</nav><h1>Boutique PlayStation</h1>
<p class="seo-lead">Consoles, manettes, casques, stockage, réalité virtuelle et packs : tout le catalogue, neuf et garanti 2 ans.</p>
<p class="seo-cats">${[...cats.keys()].sort().map((c) => `<a class="chip" href="../categorie/${slug(c)}/">${esc(famLabel[c] || c)}</a>`).join("")}</p>
<div class="seo-grid">${products.map((p) => card(p, "../")).join("")}</div>${ASSURE}`,
  jsonld: { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", name: "Boutique PlayStation", url: SITE + "boutique/", isPartOf: { "@id": SITE + "#boutique" } }, STORE] } }));
urls.push({ loc: SITE + "boutique/", pri: "0.9" });

// Catégories
for (const [c, list] of cats) {
  const s = slug(c), name = famLabel[c] || c;
  const from = Math.min(...list.map((x) => Number(x.price)));
  // Pas d'adjectif accordé dans le titre : « Consoles PS5 neufs » ou « 1 références » seraient fautifs.
  // L'état neuf est affirmé dans la description, où la phrase est autonome.
  const nb = list.length, refs = `${nb} référence${nb > 1 ? "s" : ""}`;
  out.set(`categorie/${s}/index.html`, page({ rel: 2, title: `${name} dès ${eur(from)} | CONSOL DÉPÔT`,
    description: `${name} : ${refs} en stock à partir de ${eur(from)}. Produits 100 % neufs et scellés, expédition sous 24 h ouvrées, livraison suivie 48 à 72 h, garantie 2 ans.`,
    canonical: `${SITE}categorie/${s}/`,
    body: `<nav class="seo-crumb" aria-label="Fil d’Ariane"><a href="../../index.html">Accueil</a> › <a href="../../boutique/">Boutique</a> › ${esc(name)}</nav><h1>${esc(name)}</h1>
<p class="seo-lead">${esc(catLead(name, list))}</p>
<div class="seo-grid">${list.map((p) => card(p, "../../")).join("")}</div>${ASSURE}`,
    jsonld: { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: SITE }, { "@type": "ListItem", position: 2, name: "Boutique", item: SITE + "boutique/" },
      { "@type": "ListItem", position: 3, name, item: `${SITE}categorie/${s}/` }] } }));
  urls.push({ loc: `${SITE}categorie/${s}/`, pri: "0.8" });
}

// Produits
for (const p of products) {
  const url = `${SITE}produit/${encodeURIComponent(p.id)}/`;
  const imgs = (p.images || []).filter((u) => /^https:\/\//.test(u));
  const cat = p.cat || p.family;
  const lines = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const desc = String(p.desc || T["Fiche description"] || "").trim();
  const body = `<nav class="seo-crumb" aria-label="Fil d’Ariane"><a href="../../index.html">Accueil</a> › <a href="../../boutique/">Boutique</a>${cat ? ` › <a href="../../categorie/${slug(cat)}/">${esc(famLabel[cat] || cat)}</a>` : ""} › ${esc(p.name)}</nav>
<div class="seo-prod"><div class="seo-gal">${imgs.length ? imgs.slice(0, 4).map((u, i) => `<img src="${esc(u)}" alt="${esc(p.name)}${i ? " – vue " + (i + 1) : ""}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async" width="900" height="900">`).join("") : '<span class="seo-noimg" aria-hidden="true"></span>'}</div>
<div class="seo-info"><p class="cd-eyebrow">${esc(cat || "PlayStation")} · Produit neuf</p><h1>${esc(p.name)}</h1>
<p class="seo-price big">${eur(p.price)}${Number(p.was) > Number(p.price) ? ` <s>${eur(p.was)}</s>` : ""} <small>TTC</small></p>
<p class="seo-stock">${Number(p.stock) > 0 ? "En stock" : "Épuisé pour le moment"}</p>
<p><a class="btn" href="../../index.html#/produit/${encodeURIComponent(p.id)}">${Number(p.stock) > 0 ? "Acheter sur la boutique" : "Voir le produit"}</a></p>
${desc ? `<h2>Description</h2><p>${esc(desc)}</p>` : ""}
${lines(p.specs).length ? `<h2>Caractéristiques techniques</h2><ul>${lines(p.specs).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
${p.compat ? `<h2>Compatibilité</h2><p>${esc(p.compat)}</p>` : ""}
${lines(p.box).length ? `<h2>Contenu de la boîte</h2><ul>${lines(p.box).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
<h2>Livraison, garantie et retours</h2><ul><li>Livraison suivie : 48 à 72 h ouvrables en France, 3 à 7 jours ouvrables dans l’Union européenne.</li><li>Garantie légale de conformité de 2 ans.</li><li>14 jours pour changer d’avis, frais de retour à notre charge.</li></ul>
${/^https:\/\/(www|direct)\.playstation\.com\//.test(p.lien || "") ? `<p class="cd-note">Fiche officielle du fabricant : <a href="${esc(p.lien)}" rel="noopener nofollow" target="_blank">playstation.com</a></p>` : ""}
</div></div>${ASSURE}`;
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "Product", name: p.name, sku: p.id, url, image: imgs.length ? imgs.slice(0, 4) : undefined, description: desc.slice(0, 500) || undefined, category: cat || undefined,
      itemCondition: "https://schema.org/NewCondition",
      brand: { "@type": "Brand", name: /dualsense|playstation|ps5|ps vr2|pulse|portal/i.test(p.name) ? "Sony" : company.name },
      offers: { "@type": "Offer", url, priceCurrency: "EUR", price: Number(p.price).toFixed(2), itemCondition: "https://schema.org/NewCondition",
        priceValidUntil: new Date(Date.now() + 180 * 864e5).toISOString().slice(0, 10),
        availability: Number(p.stock) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        shippingDetails: SHIPPING, hasMerchantReturnPolicy: RETURNS,
        seller: { "@type": "Organization", name: company.name, url: SITE } } },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Accueil", item: SITE }, { "@type": "ListItem", position: 2, name: "Boutique", item: SITE + "boutique/" },
      ...(cat ? [{ "@type": "ListItem", position: 3, name: famLabel[cat] || cat, item: `${SITE}categorie/${slug(cat)}/` }] : []), { "@type": "ListItem", position: cat ? 4 : 3, name: p.name, item: url }] }] };
  out.set(`produit/${p.id}/index.html`, page({ rel: 2, title: `${p.name} ${eur(p.price)} | CONSOL DÉPÔT`.slice(0, 68), description: (desc || p.name).slice(0, 155), canonical: url, body, jsonld: ld, ogImage: imgs[0] }));
  urls.push({ loc: url, pri: "0.7" });
}

// Pages d'information (textes gérés dans l'administration)
const INFO = [["cgv", "Page CGV", "Conditions générales de vente"], ["livraison", "Page Livraison", "Politique d’expédition"], ["retours", "Page Retours", "Politique de remboursement et de retour"],
  ["mentions-legales", "Page Mentions légales", "Mentions légales"], ["confidentialite", "Page Confidentialité", "Politique de confidentialité"], ["garantie", "Page Garantie", "Garantie"]];
for (const [s, key, title] of INFO) {
  if (!T[key]) continue;
  const infoUrl = `${SITE}info/${s}/`;
  out.set(`info/${s}/index.html`, page({ rel: 2, title: `${title} | CONSOL DÉPÔT`, description: `${title} de la boutique CONSOL DÉPÔT : informations complètes, claires et à jour.`, canonical: infoUrl,
    body: `<nav class="seo-crumb" aria-label="Fil d’Ariane"><a href="../../index.html">Accueil</a> › ${esc(title)}</nav><article class="seo-legal"><h1>${esc(title)}</h1>${md(T[key])}</article>`,
    jsonld: { "@context": "https://schema.org", "@graph": [
      { "@type": "WebPage", "@id": infoUrl, url: infoUrl, name: title, inLanguage: "fr-FR",
        isPartOf: { "@id": SITE + "#site" }, publisher: { "@id": SITE + "#boutique" } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Accueil", item: SITE },
        { "@type": "ListItem", position: 2, name: title, item: infoUrl }] }] } }));
  urls.push({ loc: `${SITE}info/${s}/`, pri: "0.3" });
}

// Page 404 : GitHub Pages la sert pour toute adresse inconnue.
const chips = [...cats.keys()].sort().map((c) => `<a class="chip" href="/categorie/${slug(c)}/">${esc(famLabel[c] || c)}</a>`).join("");
const page404 = page({ rel: 0, title: "Page introuvable | CONSOL DÉPÔT", noindex: true,
  description: "Cette page n’existe pas ou plus. Retrouvez nos consoles PS5, manettes, casques et accessoires PlayStation.",
  canonical: SITE,
  body: `<h1>Cette page n’existe pas</h1><p class="seo-lead">Le lien est peut-être périmé ou mal recopié. Voilà par où continuer.</p>
<p><a class="btn" href="/boutique/">Voir toute la boutique</a></p>
<h2>Nos rayons</h2><p class="seo-cats">${chips}</p>
<h2>Besoin d’aide&nbsp;?</h2><p class="seo-cats"><a class="chip" href="/#/suivi">Suivre ma commande</a><a class="chip" href="/#/faq">Questions fréquentes</a><a class="chip" href="/#/contact">Nous contacter</a></p>${ASSURE}` });
// GitHub Pages sert cette page pour N'IMPORTE QUELLE adresse inconnue, y compris /produit/xxx/ :
// les chemins doivent donc être absolus, sinon la feuille de style et le logo ne se chargent pas.
out.set("404.html", page404
  .replace(/(href|src)="assets\//g, '$1="/assets/')
  .replace(/href="index\.html"/g, 'href="/"')
  .replace(/href="index\.html#/g, 'href="/#')
  .replace(/href="(boutique|categorie|produit|info)\//g, 'href="/$1/'));

// Accueil : le bloc « plan du site » est régénéré à partir des catégories réellement publiées,
// pour qu'aucun lien n'y pointe vers un rayon disparu.
const planLiens = `<div class="cd-plan-in"><div class="cd-plan-col"><h2>Nos rayons PlayStation</h2><ul>`
  + `<li><a href="boutique/">Toute la boutique</a></li>`
  + [...cats.keys()].sort().map((c) => `<li><a href="categorie/${slug(c)}/">${esc(famLabel[c] || c)}</a></li>`).join("")
  + `</ul></div><div class="cd-plan-col"><h2>Informations</h2><ul>`
  + INFO.filter(([, key]) => T[key]).map(([s2, , t2]) => `<li><a href="info/${s2}/">${esc(t2)}</a></li>`).join("")
  + `</ul></div></div>`;

// Écriture (les anciens dossiers générés sont remplacés)
for (const dir of ["boutique", "categorie", "produit", "info"]) fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });
for (const [rel, html] of out) { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); }
fs.writeFileSync(path.join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.pri === "1.0" ? "daily" : u.pri === "0.3" ? "yearly" : "weekly"}</changefreq><priority>${u.pri}</priority></url>`).join("\n")}\n</urlset>\n`);
const basePath = new URL(SITE).pathname;
fs.writeFileSync(path.join(ROOT, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: ${basePath}admin.html\nDisallow: ${basePath}admin-connexion.html\nDisallow: ${basePath}mon-compte.html\nDisallow: ${basePath}confirmation.html\nDisallow: ${basePath}nouveau-mot-de-passe.html\n\nSitemap: ${SITE}sitemap.xml\n`);
// index.html : URL absolues (canonical, Open Graph) alignées sur l'adresse du site
for (const name of ["index.html", "index.src.html"]) {
  const idx = path.join(ROOT, name);
  if (!fs.existsSync(idx)) continue;
  let h = fs.readFileSync(idx, "utf8");
  h = h.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${SITE}$2`).replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${SITE}$2`)
    .replace(/https:\/\/[^"]*\/assets\/og-image\.png/g, `${SITE}assets/og-image.png`);
  h = h.replace(/(<nav id="cd-plan" aria-label="Toutes nos pages">)[\s\S]*?(<\/nav>)/, `$1${planLiens}$2`);
  fs.writeFileSync(idx, h);
}
console.log(`SEO : ${out.size} pages générées (${products.length} produits, ${cats.size} catégories), sitemap ${urls.length} URL, site ${SITE}`);
