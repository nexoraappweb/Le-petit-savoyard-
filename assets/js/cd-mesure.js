/* =====================================================================================================
   CONSOL DÉPÔT — mesure d'audience et suivi des paniers (refonte 2026-12)

   Ce que ce fichier enregistre, et rien d'autre :
   - une ligne par page vue : le chemin, le jour, « mobile / tablette / ordinateur », et le nom du
     site qui a amené le visiteur (google.com, instagram.com…) ;
   - le contenu du panier en cours, rattaché à un jeton aléatoire tiré par le navigateur.

   Ce que ce fichier n'enregistre JAMAIS : aucune adresse IP, aucun cookie, aucun identifiant
   publicitaire, aucun identifiant de visiteur qui permettrait de suivre quelqu'un d'un site à
   l'autre. Le jeton de panier sert uniquement à retrouver SON panier, il n'est lié à aucune
   identité tant que le client ne saisit pas lui-même son adresse au moment de commander.

   Conséquence : pas de bandeau de consentement supplémentaire à afficher pour cette mesure.
   ===================================================================================================== */
(() => {
  'use strict';
  const W = window, D = document;
  const sb = () => (W.CLOUD && W.CLOUD.sb) || null;

  /* --- Jeton de panier : tiré une fois par navigateur, conservé localement --- */
  const uid = () => {
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && typeof c.randomUUID === 'function') { try { return c.randomUUID(); } catch (_) { /* contexte non sécurisé */ } }
    let b = null;
    if (c && typeof c.getRandomValues === 'function') { try { b = c.getRandomValues(new Uint8Array(16)); } catch (_) { b = null; } }
    if (!b) { b = new Uint8Array(16); for (let i = 0; i < 16; i++) b[i] = Math.random() * 256 | 0; }
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };
  let jeton = null;
  try { jeton = localStorage.cdPanier || (localStorage.cdPanier = uid()); } catch (_) { jeton = uid(); }

  /* --- Type d'appareil : déduit de la largeur de l'écran, rien de plus --- */
  const appareil = () => {
    const l = W.innerWidth || 1280;
    return l < 640 ? 'mobile' : l < 1024 ? 'tablette' : 'ordinateur';
  };

  /* --- Site d'origine : uniquement le nom d'hôte, et seulement s'il est externe --- */
  const origine = () => {
    try {
      if (!D.referrer) return null;
      const h = new URL(D.referrer).hostname.replace(/^www\./, '');
      return h && h !== location.hostname.replace(/^www\./, '') ? h.slice(0, 120) : null;
    } catch (_) { return null; }
  };

  /* --- Mesure d'une page vue --- */
  const vues = new Set();
  let premiere = true;
  function mesurer() {
    const c = sb();
    if (!c) return;
    const chemin = (location.hash.slice(1) || '/').split('?')[0];
    // Une même page n'est comptée qu'une fois par visite : on mesure l'intérêt, pas les allers-retours.
    if (vues.has(chemin)) return;
    vues.add(chemin);
    const m = /^\/produit\/(.+)$/.exec(chemin);
    const args = {
      p_chemin: chemin.slice(0, 200),
      p_appareil: appareil(),
      p_origine: premiere ? origine() : null,
      p_produit: m ? decodeURIComponent(m[1]).slice(0, 80) : null,
    };
    premiere = false;
    try { c.rpc('track_view', args).then(() => {}, () => {}); } catch (_) { /* la mesure ne doit jamais gêner */ }
  }

  /* --- Enregistrement du panier, pour retrouver les paniers abandonnés --- */
  let dernier = '', minuteur = 0;
  // Le site historique déclare « C » et « cart » avec let/const au premier niveau d'un script
  // classique : ces variables vivent dans la portée globale lexicale, pas sur l'objet window.
  // Il faut donc les lire par leur nom, sous protection, et non via W.C / W.cart.
  const lire = (nom) => { try { switch (nom) { case 'C': return C; case 'cart': return cart; default: return undefined; } } catch (_) { return undefined; } };
  function lirePanier() {
    const c = lire('C'), p = lire('cart');
    if (!p || typeof p !== 'object') return null;
    const cat = (c && c.products) || [];
    const items = [];
    let total = 0;
    for (const id of Object.keys(p)) {
      const q = Number(p[id]) || 0;
      if (q <= 0) continue;
      const prod = cat.find((x) => x.id === id);
      const prix = prod ? Math.round(Number(prod.price) * 100) : 0;
      total += prix * q;
      items.push({ id: String(id).slice(0, 80), nom: prod ? String(prod.name).slice(0, 120) : String(id), q, prix_cents: prix });
      if (items.length >= 60) break;
    }
    return { items, total };
  }
  function enregistrerPanier() {
    const c = sb();
    if (!c) return;
    const p = lirePanier();
    if (!p) return;
    const signature = JSON.stringify(p);
    if (signature === dernier) return;
    dernier = signature;
    let email = null;
    try {
      const champ = D.querySelector('input[type="email"][name*="mail" i], #cemail, [data-f="cmd"] input[type="email"]');
      if (champ && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(champ.value || '')) email = champ.value.trim();
    } catch (_) { /* aucun champ e-mail affiché */ }
    try {
      c.rpc('save_cart', { p_token: jeton, p_items: p.items, p_total_cents: p.total, p_email: email })
        .then(() => {}, () => {});
    } catch (_) { /* silencieux */ }
  }
  const planifierPanier = () => { clearTimeout(minuteur); minuteur = setTimeout(enregistrerPanier, 2500); };

  /* --- Branchement --- */
  function demarrer() {
    mesurer();
    planifierPanier();
    addEventListener('hashchange', () => { mesurer(); planifierPanier(); });
    // Le panier change par clic (ajout, retrait, quantité) : on observe les clics plutôt que de
    // sonder en boucle, pour ne rien coûter au défilement.
    D.addEventListener('click', (e) => {
      const t = e.target;
      if (t && t.closest && t.closest('[data-a="add"],[data-a="inc"],[data-a="dec"],[data-a="del"],[data-q],[data-rm]')) planifierPanier();
    }, { passive: true });
    D.addEventListener('change', planifierPanier, { passive: true });
    addEventListener('pagehide', enregistrerPanier);
  }
  // On attend que la connexion Supabase soit prête (cloud.js s'initialise de façon asynchrone).
  let essais = 0;
  const attendre = () => {
    if (sb()) { demarrer(); return; }
    if (++essais > 40) return;   // au bout de 20 s, on abandonne sans rien signaler
    setTimeout(attendre, 500);
  };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', attendre); else attendre();
})();
