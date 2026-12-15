/* =====================================================================================================
   CONSOL DÉPÔT — couche d'interface « Nuit violette » (refonte 2026-12)
   Chargée en dernier (defer), après cd-app.js. Elle ne touche ni au panier, ni au paiement, ni aux données :
   elle réorganise et enrichit l'affichage.
   - dégradé continu piloté par le défilement (--cd-p) : plus aucune césure entre les sections ;
   - accueil recomposé en 10 blocs hiérarchisés (au lieu de ~20 rayons empilés) ;
   - rayons regroupés dans une seule section à onglets ;
   - informations de réassurance ajoutées sur les catégories, les fiches produit et la boutique ;
   - micro-interactions (halo au curseur, compteurs, apparitions en cascade), coupées si
     l'utilisateur demande moins d'animations.
   ===================================================================================================== */
(() => {
  'use strict';
  const D = document, W = window;
  const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const RM = () => W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const main = () => D.getElementById('main');
  const route = () => (location.hash.slice(1) || '/').split('?')[0];
  // Accès aux liaisons globales du site historique
  const g = (n) => { try { switch (n) {
    case 'C': return C; case 'T': return T; case 'eur': return eur; case 'cutp': return cutp;
    case 'low': return low; case 'offerTxt': return offerTxt; case 'CODE': return CODE; case 'DLV': return DLV;
    default: return undefined; } } catch (_) { return undefined; } };
  const prods = () => { const c = g('C'); return (c && c.products) || []; };
  const txt = (k) => { const t = g('T'); try { return (t && t(k)) || ''; } catch (_) { return ''; } };
  const money = (v) => { const e = g('eur'); try { return e ? e(v) : Number(v).toFixed(2) + ' €'; } catch (_) { return ''; } };
  const disc = (p) => { const c = g('cutp'); try { return c ? c(p) : 0; } catch (_) { return 0; } };
  const isLow = (p) => { const l = g('low'); try { return l ? !!l(p) : false; } catch (_) { return false; } };
  const offer = () => { const o = g('offerTxt'); try { return o ? o() : ''; } catch (_) { return ''; } };

  const SVG = (d, cls) => '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const IC = {
    truck: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7.5" cy="19" r="1.6"/><circle cx="17.5" cy="19" r="1.6"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    back: '<path d="M4 4v6h6M20 20v-6h-6"/><path d="M5 15a8 8 0 0 0 14 3M19 9A8 8 0 0 0 5 6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    chat: '<path d="M4 5h16v11H10l-6 4z"/>',
    spark: '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/>',
    pad: '<path d="M8 11h.01M16 11h.01M6 7h12a3 3 0 0 1 3 3l1 5a2.5 2.5 0 0 1-4.4 2L16 15H8l-1.6 2A2.5 2.5 0 0 1 2 15l1-5a3 3 0 0 1 3-3z"/>',
    head: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="13" width="4" height="7" rx="2"/><rect x="17.5" y="13" width="4" height="7" rx="2"/>',
    disc: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h4M7 12h10M7 16h7"/>',
    vr: '<rect x="2" y="7" width="20" height="10" rx="4"/><path d="M12 13c-1.2 2-4.6 2-5.6 0M17.6 13c-1 2-4.4 2-5.6 0"/>',
    box: '<path d="M12 3l9 4.5v9L12 21l-9-4.5v-9z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>',
    tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><path d="M7.5 7.5h.01"/>',
    game: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    plug: '<path d="M9 3v6M15 3v6M6 9h12v3a6 6 0 0 1-12 0zM12 18v3"/>',
  };

  /* -------------------------------------------------------------------------------------------------
     1. Dégradé continu : la progression du défilement pilote la nappe de couleur (--cd-p)
     ------------------------------------------------------------------------------------------------- */
  (function gradient() {
    const H = D.documentElement;
    let raf = 0, dernier = '';
    const set = () => {
      raf = 0;
      const d = H.scrollHeight - innerHeight;
      const p = d > 0 ? Math.min(1, Math.max(0, scrollY / d)) : 0;
      // --cd-p pilote la géométrie des halos du fond. Ce fond est un calque fixe plus grand que
      // l'écran : à chaque changement de la variable, le navigateur doit le redessiner en entier.
      // En écrivant une valeur continue, on provoquait un repaint plein écran à chaque image, et le
      // défilement tombait à 2 images par seconde (mesuré). On avance donc par paliers : 64 marches
      // sur toute la hauteur de la page. Le déplacement du dégradé reste invisible à l'œil, et le
      // défilement remonte à la cadence de l'écran.
      const v = (Math.round(p * 64) / 64).toFixed(4);
      if (v === dernier) return;
      dernier = v;
      H.style.setProperty('--cd-p', v);
    };
    addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(set); }, { passive: true });
    addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(set); }, { passive: true });
    set();
  })();

  /* -------------------------------------------------------------------------------------------------
     2. Apparitions au défilement (en plus de celles de cd-app.js) et halo au curseur
     ------------------------------------------------------------------------------------------------- */
  let revIO = null;
  function reveal(root) {
    if (RM() || !('IntersectionObserver' in W)) return;
    D.documentElement.classList.add('cd-motion');
    revIO = revIO || new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('cd-in'); revIO.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });
    $$('[data-cdx-rev]:not([data-cdx-seen])', root).forEach((el, i) => {
      el.dataset.cdxSeen = '1';
      el.classList.add(el.dataset.cdxRev === 'stagger' ? 'cd-stagger' : 'cd-reveal');
      el.style.setProperty('--cd-d', ((i % 4) * 0.05).toFixed(2) + 's');
      revIO.observe(el);
    });
  }
  // Halo violet qui suit le curseur sur les cartes
  addEventListener('pointermove', (e) => {
    if (RM()) return;
    const t = e.target;
    if (!t || !t.closest) return;
    const c = t.closest('#main article.pc, .cdx-u');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 100).toFixed(1) + '%');
    c.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
  }, { passive: true });

  // Filet de sécurité : aucun bloc ne doit rester invisible.
  // Les systèmes d'apparition historiques masquent un élément jusqu'à ce qu'un script lui pose une
  // classe. Si l'observateur ne se déclenche pas (élément déplacé dans le DOM, animation figée hors
  // écran, script interrompu), le contenu disparaîtrait définitivement. On repasse donc derrière.
  const REVEAL = [['[data-g]', 'on'], ['[data-x]', 'in'], ['.rv', 'in'], ['.rvx', 'go'], ['.bx', 'bx-in'],
    ['.ax', 'go'], ['.cd-reveal', 'cd-in'], ['.cd-stagger', 'cd-in']];
  let safetyRaf = 0;
  function revealSafety(root) {
    if (safetyRaf) return;
    safetyRaf = requestAnimationFrame(() => {
      safetyRaf = 0;
      const limite = innerHeight * 1.05;
      REVEAL.forEach(([sel, cls]) => {
        $$(sel, root || D).forEach((el) => {
          if (el.classList.contains(cls)) return;
          const r = el.getBoundingClientRect();
          // Dès qu'un bloc est entré dans l'écran (ou l'a déjà dépassé), il doit être visible.
          if (!r.height || r.top > limite) return;
          el.classList.add(cls);
          // La couche d'animations historique repose les classes d'entrée à chaque re-rendu de la page :
          // un bloc déjà apparu redevenait invisible. On le marque comme traité pour de bon.
          if (cls === 'bx-in') { el.dataset.bxs = '1'; el.classList.remove('bx'); }
        });
      });
    });
  }

  // Compteurs : les chiffres de preuve montent quand ils entrent à l'écran
  let cntIO = null;
  function counters(root) {
    const els = $$('[data-cdx-count]:not([data-cdx-done])', root);
    if (!els.length) return;
    if (RM() || !('IntersectionObserver' in W)) { els.forEach((e) => { e.dataset.cdxDone = '1'; e.textContent = e.dataset.cdxCount; }); return; }
    cntIO = cntIO || new IntersectionObserver((es) => es.forEach((x) => {
      if (!x.isIntersecting) return;
      cntIO.unobserve(x.target);
      const el = x.target, raw = el.dataset.cdxCount, m = raw.match(/\d[\d\s\u202f\u00a0]*\d|\d/);
      if (!m) { el.textContent = raw; return; }
      // Le reste du libellé est conservé tel quel (« 48 h », « −20 % »…) : seul le nombre est animé
      const before = raw.slice(0, m.index), after = raw.slice(m.index + m[0].length);
      const to = parseInt(m[0].replace(/[\s\u202f\u00a0]/g, ''), 10), t0 = performance.now(), dur = 900;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur), v = Math.round(to * (1 - Math.pow(1 - k, 3)));
        el.textContent = before + v.toLocaleString('fr-FR') + after;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }), { threshold: 0.4 });
    els.forEach((e) => { e.dataset.cdxDone = '1'; e.textContent = e.dataset.cdxCount.replace(/\d[\d\s\u202f\u00a0]*\d|\d/, '0'); cntIO.observe(e); });
  }

  /* -------------------------------------------------------------------------------------------------
     2b. Produits sombres : un fond plus clair derrière eux
     Une manette noire sur fond violet sombre ne se voit pas. On mesure la luminosité moyenne de la
     photo (les images sont servies avec CORS, le canevas n'est donc pas verrouillé) et on éclaircit
     la vignette quand le produit est trop sombre. Une mesure par image, mise en cache.
     ------------------------------------------------------------------------------------------------- */
  const LUM = new Map();
  let lumFile = 0;
  const lumQueue = [];
  // Exécute une tâche quand le navigateur n'a rien de plus urgent à faire (jamais pendant une
  // animation ou un défilement). Repli sur un simple délai si le navigateur ne connaît pas requestIdleCallback.
  const auRepos = (fn) => (W.requestIdleCallback ? W.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 150));
  function mesurer(src) {
    return new Promise((ok) => {
      if (LUM.has(src)) return ok(LUM.get(src));
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.decoding = 'async';
      // Le dessin sur canvas oblige le navigateur à décoder l'image à sa taille réelle (jusqu'à
      // 920 Ko pour certaines fiches). Fait pendant le défilement, cela provoquait des à-coups de
      // près d'une demi-seconde. On attend donc un moment creux : le résultat n'a aucune urgence,
      // il ne sert qu'à éclaircir le fond des visuels très sombres.
      im.onload = () => auRepos(() => {
        try {
          const T = 44, cv = D.createElement('canvas');
          cv.width = cv.height = T;
          const cx = cv.getContext('2d', { willReadFrequently: true });
          cx.drawImage(im, 0, 0, T, T);
          const d = cx.getImageData(0, 0, T, T).data;
          let tot = 0, n = 0;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 170) continue;
            tot += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
            n++;
          }
          const v = n > 40 ? tot / n : 255;
          LUM.set(src, v);
          ok(v);
        } catch (_) { LUM.set(src, 255); ok(255); }
      });
      im.onerror = () => { LUM.set(src, 255); ok(255); };
      im.src = src;
    });
  }
  function suivant() {
    // Une seule mesure à la fois : deux décodages simultanés suffisaient à faire sauter le défilement.
    if (lumFile >= 1 || !lumQueue.length) return;
    const img = lumQueue.shift();
    const src = img.currentSrc || img.src;
    if (!src || !/^https?:/.test(src)) { suivant(); return; }
    lumFile++;
    mesurer(src).then((v) => {
      lumFile--;
      const st = img.closest('.stage');
      if (st) st.classList.toggle('cd-sombre', v < 78);
      suivant();
    });
  }
  let lumIO = null;
  function eclairerSombres(root) {
    if (!('IntersectionObserver' in W)) return;
    lumIO = lumIO || new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      lumIO.unobserve(e.target);
      const img = e.target;
      const fin = () => { lumQueue.push(img); suivant(); };
      if (img.complete) fin(); else img.addEventListener('load', fin, { once: true });
    }), { rootMargin: '300px' });
    $$('.stage img.shot:not([data-cdx-lum])', root).forEach((img) => {
      img.dataset.cdxLum = '1';
      lumIO.observe(img);
    });
  }

  /* -------------------------------------------------------------------------------------------------
     3. Accueil : recomposition en blocs hiérarchisés
     ------------------------------------------------------------------------------------------------- */
  // Rayons de la boutique : libellé affiché, clé de section historique, filtre de la boutique
  const RAILS = [
    ['Meilleures ventes', 'Ventes', 'Tout'],
    ['Consoles PS5', 'Consoles', 'Consoles'],
    ['Manettes', 'Manettes', 'Manettes DualSense'],
    ['Casques', 'Casques', 'Casques'],
    ['Packs', 'Bundles', 'Bundles'],
    ['Accessoires', 'Accessoires', 'Accessoires'],
    ['Jeux', 'Jeux', 'Jeux'],
    ['Dernières unités', 'Dernières', 'Dernières unités'],
  ];
  // Univers : clé, filtre boutique, icône, description longue (ce que le client y trouve et pour qui)
  const UNIS = [
    ['Consoles PS5', 'Consoles', '🎮', (p) => p.family === 'Consoles',
      'Standard, Slim, Digital Edition ou Pro. Toutes neuves, scellées, avec la manette DualSense incluse et la garantie légale de 2 ans. On t’aide à choisir selon ton écran et ton budget.'],
    ['Manettes DualSense', 'Manettes DualSense', '🕹️', (p) => /^Manettes/.test(p.cat || ''),
      'Retour haptique, gâchettes adaptatives, micro intégré. Coloris classiques et éditions limitées, plus la DualSense Edge personnalisable pour le jeu compétitif.'],
    ['Casques', 'Casques', '🎧', (p) => (p.cat || '') === 'Casques',
      'PULSE 3D, Elite et Explore : audio 3D Tempest, micro antibruit et autonomie longue durée pour entendre arriver l’adversaire avant de le voir.'],
    ['Packs prêts à jouer', 'Bundles', '🎁', (p) => p.family === 'Bundles',
      'Console, manette, casque et jeux réunis dans un seul colis, moins cher qu’à l’unité. L’économie exacte est affichée sur chaque pack : tu déballes, tu branches, tu joues.'],
    ['Stockage SSD', 'Accessoires', '💾', (p) => (p.cat || '') === 'Stockage SSD',
      'SSD NVMe compatibles PS5, installés en moins de 5 minutes : de quoi garder tous tes jeux installés sans jamais désinstaller.'],
    ['PS VR2', 'Accessoires', '🥽', (p) => /PS VR2/.test(p.cat || ''),
      'Casque PS VR2, manettes Sense et packs jeux inclus : OLED 4K HDR, suivi oculaire et retour haptique pour passer dans le jeu.'],
    ['Façades et accessoires', 'Accessoires', '🎨', (p) => p.family === 'Accessoires' && !/^(Manettes|Casques)/.test(p.cat || '') && (p.cat || '') !== 'Stockage SSD' && !/PS VR2/.test(p.cat || ''),
      'Façades de rechange, stations de charge, supports et télécommandes : le setup complet pour personnaliser et ranger ta PS5.'],
    ['Jeux PS5', 'Jeux', '💿', (p) => p.family === 'Jeux',
      'Les sorties et les incontournables PS5, neufs et sous blister, expédiés avec le reste de ta commande.'],
  ];
  const UCOL = ['var(--cd-vio)', 'var(--cd-mag)', 'var(--cd-vio-300)', 'var(--cd-mag-300)',
    'var(--cd-vio-600)', 'var(--cd-mag-600)', 'var(--cd-vio-700)', 'var(--cd-vio-200)'];

  function secByBg(m, key) { return $(':scope > section[data-bg="' + (W.CSS && CSS.escape ? CSS.escape(key) : key) + '"]', m); }

  // Mots du ruban : le catalogue en un coup d'œil. Les promesses sont déjà juste au-dessus,
  // dans l'ouverture : les répéter ici n'apporterait rien.
  const RIBBON = ['Consoles PS5', 'Manettes DualSense', 'Casques PULSE', 'PS VR2',
    'Stockage SSD', 'Façades', 'Packs prêts à jouer', 'Jeux PS5'];
  const RSYM = ['△', '○', '✕', '□'];
  function homeTrust(m) {
    const s = secByBg(m, 'Garanties');
    if (!s || s.dataset.cdxUi) return;
    s.dataset.cdxUi = '1';
    // Les bandeaux défilants prennent la place de l'ancienne bande de texte, entre l'ouverture et les rayons
    const words = RIBBON.map((t, i) => '<span class="kw">' + esc(t) + '</span><i aria-hidden="true">' + RSYM[i % 4] + '</i>').join('');
    const deals = prods().filter((p) => disc(p) > 0).sort((a, b) => disc(b) - disc(a)).slice(0, 6);
    const line = deals.length
      ? deals.map((p) => '<a class="kd" href="#/produit/' + esc(p.id) + '"><u>−' + disc(p) + ' %</u><b>' + esc(p.name) + '</b><em>' + money(p.price) + '</em></a>').join('')
      : words;
    const rail = (inner, speed, cls) => '<div class="kx-r ' + cls + '"><div class="kx-t" data-sp="' + speed + '">' +
      ('<div class="kx-h">' + inner + '</div>').repeat(4) + '</div></div>';
    s.className = 'kx cdx-ribbon';
    s.setAttribute('aria-label', 'Nos garanties et nos bonnes affaires');
    s.innerHTML = rail(words, 55, 'a') + rail(line, -40, 'b');
  }

  function homeUnivers(m) {
    const s = secByBg(m, 'Univers');
    if (!s || s.dataset.cdxUi) return;
    const all = prods();
    if (!all.length) return;
    s.dataset.cdxUi = '1';
    const rows = UNIS.map((u, i) => {
      const l = all.filter(u[3]);
      return l.length ? { name: u[0], f: u[1], ic: u[2], d: u[4], l, c: UCOL[i % UCOL.length] } : null;
    }).filter(Boolean);
    if (!rows.length) return;
    const card = (r, k) => {
      const min = Math.min(...r.l.map((p) => p.price));
      const best = Math.max(0, ...r.l.map(disc));
      const wide = k === 0;
      const body = '<div class="cdx-u-body"><h3>' + esc(r.name) + '</h3><p>' + esc(r.d) + '</p></div>';
      const meta = '<div class="cdx-u-meta"><span class="cdx-u-price"><small>' + r.l.length + ' produit' + (r.l.length > 1 ? 's' : '') + ' en stock</small>dès ' + money(min) + '</span><span class="cdx-u-go" aria-hidden="true"></span></div>';
      return '<a class="cdx-u' + (wide ? ' cdx-u-wide' : '') + '" style="--c:' + r.c + '" href="#/boutique?f=' + encodeURIComponent(r.f) + '">' +
        (best > 0 ? '<span class="cdx-u-tag">jusqu’à −' + best + ' %</span>' : '') +
        '<span class="cdx-u-ic" aria-hidden="true">' + r.ic + '</span>' + body + meta + '</a>';
    };
    s.innerHTML = '<div class="cdx-wrap">' +
      '<div class="cdx-head" data-cdx-rev="1">' +
        '<span class="cd-eyebrow">Nos rayons</span>' +
        '<h2>' + esc(txt('Univers titre') || 'Choisis ton rayon PlayStation') + '</h2>' +
        '<p>' + esc(txt('Univers texte') || '') + '</p>' +
      '</div>' +
      '<div class="cdx-uni" data-cdx-rev="stagger">' + rows.map(card).join('') + '</div>' +
      '</div>';
  }

  // Une seule section de rayons, à onglets : la page raccourcit sans rien perdre du catalogue
  function homeRails(m) {
    if ($('#cdx-rails', m)) return;
    const found = [];
    RAILS.forEach(([label, key, filter]) => {
      const sec = secByBg(m, key);
      if (!sec) return;
      const rail = $('.car', sec) || $('.xpg', sec) || $('.grid', sec);
      if (!rail) return;
      const n = $$('article', rail).length;
      if (!n) return;
      found.push({ label, key, filter, rail, n });
      sec.hidden = true; sec.classList.add('cd-hide');
    });
    if (!found.length) return;
    const host = D.createElement('section');
    host.id = 'cdx-rails';
    host.className = 'sec';
    host.dataset.bg = 'Rayons';
    host.innerHTML = '<div class="cdx-wrap">' +
      '<div class="cdx-head cdx-sechead" data-cdx-rev="1"><div>' +
        '<span class="cd-eyebrow">Le catalogue</span>' +
        '<h2>Ce qui part le plus vite en ce moment</h2>' +
        '<p>Tout est neuf, en stock dans nos entrepôts et expédié sous 24 h ouvrées. Change de rayon sans quitter la page.</p>' +
      '</div></div>' +
      '<div class="cdx-tabs" role="tablist" aria-label="Rayons de la boutique">' +
        found.map((f, i) => '<button type="button" class="cdx-tab" role="tab" id="cdxt-' + i + '" aria-controls="cdxp-' + i + '" aria-selected="' + (i === 0) + '" data-cdx-tab="' + i + '">' + esc(f.label) + '<em>' + f.n + '</em></button>').join('') +
      '</div>' +
      found.map((f, i) => '<div class="cdx-panel" role="tabpanel" id="cdxp-' + i + '" aria-labelledby="cdxt-' + i + '"' + (i ? ' hidden' : '') + '></div>').join('') +
      '<p class="cdx-railfoot"></p>' +
      '</div>';
    const anchor = secByBg(m, 'Promos') || secByBg(m, 'Univers');
    (anchor || m.lastElementChild).insertAdjacentElement('afterend', host);
    found.forEach((f, i) => {
      const panel = $('#cdxp-' + i, host);
      panel.appendChild(f.rail);
      panel.insertAdjacentHTML('beforeend', '<p class="cdx-more"><a class="btn ghost" href="#/boutique?f=' + encodeURIComponent(f.filter) + '">Voir les ' + f.n + ' produits du rayon ' + esc(f.label.toLowerCase()) + '</a></p>');
    });
    const select = (b) => {
      const k = b.dataset.cdxTab;
      $$('[data-cdx-tab]', host).forEach((x) => {
        const on = x === b;
        x.setAttribute('aria-selected', String(on));
        x.tabIndex = on ? 0 : -1;
      });
      $$('.cdx-panel', host).forEach((p, i) => {
        const show = String(i) === k;
        p.hidden = !show;
        p.classList.remove('cdx-anim');
        if (show && !RM()) { void p.offsetWidth; p.classList.add('cdx-anim'); setTimeout(() => p.classList.remove('cdx-anim'), 600); }
      });
    };
    $$('[data-cdx-tab]', host).forEach((x, i) => { x.tabIndex = i ? -1 : 0; });
    host.addEventListener('click', (e) => { const b = e.target.closest('[data-cdx-tab]'); if (b) select(b); });
    // Flèches, Début et Fin : navigation clavier attendue d'une barre d'onglets
    host.addEventListener('keydown', (e) => {
      const b = e.target.closest('[data-cdx-tab]');
      if (!b) return;
      const tabs = $$('[data-cdx-tab]', host), i = tabs.indexOf(b);
      let n = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i + tabs.length - 1) % tabs.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = tabs.length - 1;
      if (n < 0) return;
      e.preventDefault();
      select(tabs[n]);
      tabs[n].focus();
    });
  }

  function homeProof(m) {
    const s = secByBg(m, 'Pourquoi');
    if (!s || s.dataset.cdxUi) return;
    const c = g('C'); if (!c) return;
    s.dataset.cdxUi = '1';
    const all = prods();
    const nCat = new Set(all.map((p) => p.cat).filter(Boolean)).size;
    const nPack = all.filter((p) => p.family === 'Bundles').length;
    const best = Math.max(0, ...all.map(disc));
    const stats = [
      [String(all.length), 'références PlayStation neuves, prêtes à expédier'],
      [String(nCat || 8), 'rayons : consoles, manettes, casques, SSD, PS VR2, packs…'],
      ['48 h', 'de délai d’expédition maximum, du lundi au vendredi'],
      best > 0 ? ['−' + best + ' %', 'de remise maximale sur les promotions en cours'] : [String(nPack || 0), 'packs prêts à jouer, moins chers qu’à l’unité'],
    ];
    const why = ((c.lists && c.lists.Pourquoi) || []).slice(0, 6);
    const whyIc = ['🎯', '🎁', '📋', '💬', '🛒', '🏷️'];
    s.innerHTML = '<div class="cdx-wrap">' +
      '<div class="cdx-head" data-cdx-rev="1">' +
        '<span class="cd-eyebrow">Pourquoi nous</span>' +
        '<h2>' + esc(txt('Pourquoi titre') || 'Acheter ici, c’est acheter tranquille') + '</h2>' +
        '<p>' + esc(txt('Pourquoi texte') || '') + '</p>' +
      '</div>' +
      '<ul class="cdx-stats" data-cdx-rev="stagger">' +
        stats.map(([a, b]) => '<li><b data-cdx-count="' + esc(a) + '">' + esc(a) + '</b><span>' + esc(b) + '</span></li>').join('') +
      '</ul>' +
      (why.length ? '<div class="cdx-why" data-cdx-rev="stagger" style="margin-top:clamp(2rem,4vw,3rem)">' +
        why.map(([a, b], i) => '<article><span class="cdx-why-ic" aria-hidden="true">' + whyIc[i % whyIc.length] + '</span><h3>' + esc(a) + '</h3><p>' + esc(b) + '</p></article>').join('') +
      '</div>' : '') +

      '</div>';
  }

  function homeFinal(m) {
    const s = secByBg(m, 'CTA');
    if (!s || s.dataset.cdxUi) return;
    s.dataset.cdxUi = '1';
    const u = offer();
    const code = (() => { try { return g('CODE') || ''; } catch (_) { return ''; } })();
    const nLow = prods().filter(isLow).length;
    const urge = u
      ? '<p class="cdx-urg">' + u + '</p>'
      : nLow ? '<p class="cdx-urg"><i class="cdx-live"></i>' + nLow + ' référence' + (nLow > 1 ? 's' : '') + ' en stock limité : une fois vendue' + (nLow > 1 ? 's' : '') + ', il faut attendre le réassort.</p>' : '';
    s.innerHTML = '<div class="cdx-final" data-cdx-rev="1">' +
      '<span class="cd-eyebrow">Prêt à jouer</span>' +
      '<h2>' + esc(txt('CTA titre') || 'Ta prochaine partie commence maintenant') + '</h2>' +
      '<p>Commande aujourd’hui avant 15 h, ton colis part dès demain matin avec son numéro de suivi. ' +
      (code ? 'Le code <b>' + esc(code) + '</b> t’offre −10 % au moment de payer.' : 'Prix TTC, aucun frais caché.') + '</p>' +
      urge +
      '<div class="cdx-row"><a class="btn big" href="#/boutique?f=Consoles">Choisir ma PS5 neuve</a>' +
      '<a class="btn big ghost" href="#/boutique">Voir toute la boutique</a></div>' +
      '<ul class="cdx-mini"><li>Produits 100 % neufs</li><li>Garantie légale 2 ans</li><li>Retour 14 jours</li><li>Paiement sécurisé Stripe</li><li>Livraison suivie</li></ul>' +
      '</div>';
  }

  // Ouverture : on ajoute sous les boutons une ligne de preuves factuelles (aucun chiffre inventé)
  function homeHero(m) {
    const h = $('section.hero', m);
    if (!h || h.dataset.cdxUi) return;
    h.dataset.cdxUi = '1';
    const row = $('.ht .row', h) || $('.row', h);
    if (!row) return;
    const all = prods();
    const bits = [
      ['100 % neuf', 'scellé d’origine'],
      ['48 à 72 h', 'livraison France'],
      ['2 ans', 'garantie légale'],
      ['14 jours', 'pour changer d’avis'],
    ];
    row.insertAdjacentHTML('afterend', '<ul class="cdx-herop" data-cdx-rev="stagger">' +
      bits.map(([a, b]) => '<li><b>' + a + '</b><span>' + b + '</span></li>').join('') + '</ul>' +
      (all.length ? '<p class="cdx-herolive"><i class="cdx-live"></i>' + all.length + ' références PlayStation en stock, expédiées depuis la France</p>' : ''));
  }

  // Sections qui n'apportent plus rien une fois la page resserrée
  const HIDE = ['Pause', 'Pause 2', 'Newsletter'];
  function homeTrim(m) {
    HIDE.forEach((k) => { const s = secByBg(m, k); if (s) { s.hidden = true; s.classList.add('cd-hide'); } });
    $$(':scope > section.kx:not(.cdx-ribbon)', m).forEach((k) => { k.hidden = true; k.classList.add('cd-hide'); });
    const alrs = $(':scope > section.alrs', m); if (alrs) { alrs.hidden = true; alrs.classList.add('cd-hide'); }
    // Engagements : son contenu est repris dans la section « Pourquoi nous »
    const eng = secByBg(m, 'Engagements'); if (eng) { eng.hidden = true; eng.classList.add('cd-hide'); }
  }

  // Ordre final de l'accueil
  const ORDER = ['Hero', 'Garanties', 'Univers', 'Promos', 'Rayons', 'Pourquoi', 'Avis', 'Guide', 'FAQ', 'CTA'];
  function homeOrder(m) {
    let prev = $('section.hero', m);
    if (!prev) return;
    ORDER.slice(1).forEach((k) => {
      const s = secByBg(m, k);
      if (!s || s.hidden) return;
      if (s !== prev) prev.insertAdjacentElement('afterend', s);
      prev = s;
    });
  }

  /* Respirations visuelles : trois blocs de texte s'enchaînaient sans la moindre image
     (Univers 1 609 caractères, Pourquoi nous 1 141, FAQ 2 081). On intercale de vraies
     photographies, seules, sans texte par-dessus.
     Chaque bande est réglable depuis l'administration (onglet « Bandes images ») :
     - l'image elle-même, remplaçable           -> C.images['Bande 1'…'Bande 3']
     - le cadrage vertical, de 0 à 100 %         -> texte « Bande N cadrage »
     - la hauteur affichée, en rem               -> texte « Bande N hauteur »
     Sans réglage, on retombe sur les valeurs livrées avec le site. */
  const RESPIRE = [
    { apres: 'Univers',  img: 'assets/img/bande-dualsense.jpg',      alt: 'Manette DualSense PlayStation 5 en gros plan' },
    { apres: 'Pourquoi', img: 'assets/img/bande-rayon-manettes.jpg', alt: 'Rayon de manettes DualSense dans la boutique' },
    { apres: 'FAQ',      img: 'assets/img/bande-setup.jpg',          alt: 'Installation de jeu avec une PlayStation 5' },
  ];
  // Réglages d'une bande : ce que l'administration a enregistré, sinon la valeur d'origine.
  function bandeReglages(n) {
    const d = RESPIRE[n];
    const c = g('C');
    const src = (c && c.images && c.images['Bande ' + (n + 1)]) || d.img;
    const cad = parseFloat(txt('Bande ' + (n + 1) + ' cadrage'));
    const haut = parseFloat(txt('Bande ' + (n + 1) + ' hauteur'));
    const zoom = parseFloat(txt('Bande ' + (n + 1) + ' zoom'));
    return {
      src,
      alt: d.alt,
      cadrage: isFinite(cad) ? Math.min(100, Math.max(0, cad)) : 50,
      hauteur: isFinite(haut) && haut > 0 ? Math.min(40, Math.max(5, haut)) : 0,
      zoom: isFinite(zoom) && zoom >= 100 ? Math.min(300, zoom) : 100,
    };
  }
  function appliquerBande(img, r) {
    if (img.getAttribute('src') !== r.src) img.setAttribute('src', r.src);
    img.setAttribute('alt', r.alt);
    img.style.objectPosition = '50% ' + r.cadrage + '%';
    img.style.height = r.hauteur ? r.hauteur + 'rem' : '';
    // Le zoom agrandit l'image dans son cadre : le débordement est masqué par la section.
    // L'origine suit le cadrage, sinon zoomer déplacerait le sujet hors du bandeau.
    img.style.transformOrigin = '50% ' + r.cadrage + '%';
    img.style.transform = r.zoom > 100 ? 'scale(' + (r.zoom / 100) + ')' : '';
  }
  function homeRespire(m) {
    RESPIRE.forEach((d, n) => {
      const s = secByBg(m, d.apres);
      if (!s) return;
      const r = bandeReglages(n);
      const voisine = s.nextElementSibling;
      // La bande existe déjà : on la met à jour au lieu de la recréer, pour que les réglages
      // enregistrés dans l'administration s'appliquent immédiatement.
      if (voisine && voisine.classList.contains('cdx-resp')) {
        const i = voisine.querySelector('img');
        if (i) appliquerBande(i, r);
        return;
      }
      const bloc = D.createElement('section');
      bloc.className = 'cdx-resp cd-reveal';
      bloc.dataset.cdxResp = String(n);
      bloc.setAttribute('aria-hidden', 'true');
      const i = D.createElement('img');
      i.loading = 'lazy';
      i.decoding = 'async';
      appliquerBande(i, r);
      bloc.appendChild(i);
      s.insertAdjacentElement('afterend', bloc);
    });
  }
  // L'administration appelle cette fonction après un réglage, sans recharger la page.
  W.cdMajBandes = () => { const m = main(); if (m) homeRespire(m); };

  function enhanceHome(m) {
    homeHero(m); homeTrust(m); homeUnivers(m); homeRails(m); homeProof(m); homeFinal(m);
    homeTrim(m); homeOrder(m); homeRespire(m);
    D.body.classList.add('cd-home');
  }

  /* -------------------------------------------------------------------------------------------------
     4. Fiche produit : barre d'achat collante, date de livraison estimée, réassurance
     ------------------------------------------------------------------------------------------------- */
  function enhanceProduct(m, id) {
    const all = prods(), p = all.find((x) => x.id === id);
    const info = $('.pinfo', m);
    if (!info || info.dataset.cdxUi === id) return;
    info.dataset.cdxUi = id;

    // Date de livraison estimée, calculée en jours ouvrables comme sur la page de suivi
    const d = g('DLV'); const dl = (() => { try { return d ? d('France') : { a: 2, b: 3, t: '48 à 72 h ouvrables' }; } catch (_) { return { a: 2, b: 3, t: '48 à 72 h ouvrables' }; } })();
    const add = (n) => { const x = new Date(); let k = n; while (k > 0) { x.setDate(x.getDate() + 1); const w = x.getDay(); if (w > 0 && w < 6) k--; } return x; };
    const fmt = (x) => x.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const inStock = !p || p.stock > 0;
    // La fiche affiche déjà une date de livraison estimée (.pship) et une liste de réassurance (ul.safe) :
    // on n'ajoute les nôtres que si elles manquent, pour ne jamais répéter la même information.
    const dejaShip = !!$('.pship', info), dejaSafe = !!$('ul.safe', info);
    const ship = inStock && !dejaShip
      ? '<div class="cdx-ship">' + SVG(IC.truck) + '<span>Commandé aujourd’hui, <b>livré entre le ' + fmt(add(dl.a)) + ' et le ' + fmt(add(dl.b)) + '</b> en France métropolitaine, suivi inclus.</span></div>'
      : '';
    const assure = dejaSafe ? '' : '<ul class="cdx-assure">' +
      '<li>' + SVG(IC.shield) + '<span><b>Neuf et scellé</b><span>Jamais d’occasion ni de reconditionné. Garantie légale de conformité de 2 ans.</span></span></li>' +
      '<li>' + SVG(IC.back) + '<span><b>14 jours pour changer d’avis</b><span>Retour sans justification, frais à notre charge, remboursé sous 14 jours.</span></span></li>' +
      '<li>' + SVG(IC.lock) + '<span><b>Paiement sécurisé</b><span>Carte bancaire, Apple Pay ou Klarna via Stripe. Aucune donnée bancaire conservée.</span></span></li>' +
      '<li>' + SVG(IC.chat) + '<span><b>Une question ?</b><span>On répond avant et après l’achat, depuis la page Contact ou l’assistant du site.</span></span></li>' +
      '</ul>';
    // Le bouton d'ajout sert de repère : pour insérer au bon endroit, puis pour la barre collante.
    const ajout = $('[data-a="add"]', info);
    if (ship || assure) {
      // On insère DANS la colonne d'achat : après la barre d'achat si elle existe, sinon après le bouton.
      const host = ajout ? (ajout.closest('.buybar') || ajout) : null;
      if (host && info.contains(host)) host.insertAdjacentHTML('afterend', ship + assure);
      else info.insertAdjacentHTML('beforeend', ship + assure);
    }

    // Barre d'achat collante sur mobile : le prix et le bouton restent accessibles au pouce
    $('.cdx-buybar')?.remove();
    if (p) {
      const bar = D.createElement('div');
      bar.className = 'cdx-buybar';
      bar.innerHTML = '<span class="cdx-bb-t"><b>' + money(p.price) + '</b><small>' + esc(p.name) + '</small></span>' +
        '<button class="btn" type="button" data-a="add" data-v="' + esc(p.id) + '"' + (p.stock ? '' : ' disabled') + '>' + (p.stock ? 'Ajouter au panier' : 'Épuisé') + '</button>';
      D.body.appendChild(bar);
      if ('IntersectionObserver' in W && ajout) {
        const io = new IntersectionObserver((es) => es.forEach((e) => bar.classList.toggle('cdx-on', !e.isIntersecting)), { threshold: 0 });
        io.observe(ajout);
      } else bar.classList.add('cdx-on');
    }
  }

  /* -------------------------------------------------------------------------------------------------
     5. Boutique : une introduction qui informe au lieu d'une simple liste
     ------------------------------------------------------------------------------------------------- */
  const SHOP_INTRO = {
    'Tout': ['Toute la boutique PlayStation', 'Consoles, manettes, casques, SSD, PS VR2, façades, jeux et packs : tout est neuf, scellé et expédié depuis la France sous 24 h ouvrées.'],
    'Consoles': ['Consoles PS5 neuves', 'PS5 Standard, Slim, Digital Edition et PS5 Pro. Chaque console est livrée complète (manette DualSense, câbles, socle) et couverte 2 ans par la garantie légale.'],
    'Manettes DualSense': ['Manettes DualSense', 'Retour haptique, gâchettes adaptatives et micro intégré. Coloris standards, éditions limitées et DualSense Edge personnalisable pour le jeu compétitif.'],
    'Casques': ['Casques PlayStation', 'PULSE 3D, PULSE Elite et PULSE Explore : audio 3D Tempest, micro antibruit escamotable et plusieurs heures d’autonomie sans fil.'],
    'Accessoires': ['Accessoires et stockage PS5', 'SSD NVMe compatibles, stations de charge, supports, façades de rechange et PS VR2 : tout ce qui complète le setup, avec la compatibilité indiquée sur chaque fiche.'],
    'Bundles': ['Packs prêts à jouer', 'Console, manette, casque et jeux réunis dans un seul colis, à un prix inférieur à l’achat séparé. L’économie réalisée est affichée sur chaque pack.'],
    'Jeux': ['Jeux PS5 neufs', 'Les sorties et les incontournables PS5, neufs et sous blister, expédiés avec le reste de ta commande.'],
    'Promotions': ['Promotions en cours', 'Des remises réelles, avec l’ancien prix barré uniquement sur les vraies baisses et une date de fin affichée. Quand le compte à rebours s’arrête, l’offre aussi.'],
    'Dernières unités': ['Derniers exemplaires', 'Ces références sont en toute fin de stock. Une fois vendues, il faut attendre le réassort du fournisseur.'],
  };
  function enhanceShop(m, qs) {
    const f = new URLSearchParams(qs || '').get('f') || 'Tout';
    const head = $('h1, .shh h2, .sh h2', m);
    if (!head || m.dataset.cdxShop === f) return;
    m.dataset.cdxShop = f;
    $('.cdx-shopintro', m)?.remove();
    const t = SHOP_INTRO[f];
    if (!t) return;
    head.insertAdjacentHTML('afterend',
      '<p class="cdx-shopintro">' + esc(t[1]) + '</p>' +
      '<ul class="cdx-assure cdx-shopassure">' +
      '<li>' + SVG(IC.truck) + '<span><b>Expédié sous 24 h ouvrées</b><span>France 48 à 72 h ouvrables, Europe 3 à 7 jours, suivi inclus.</span></span></li>' +
      '<li>' + SVG(IC.shield) + '<span><b>Neuf, garanti 2 ans</b><span>Garantie légale de conformité sur chaque produit.</span></span></li>' +
      '<li>' + SVG(IC.back) + '<span><b>Retour 14 jours</b><span>Frais de retour à notre charge.</span></span></li>' +
      '</ul>');
  }

  /* -------------------------------------------------------------------------------------------------
     6. Branchement : après chaque affichage de page
     ------------------------------------------------------------------------------------------------- */
  // run() modifie lui-même le contenu de #main (réordonnancement des blocs, insertion des rubans,
  // retrait de la barre d'achat). Sans précaution, l'observateur de mutations repart à chaque passe :
  // le site tournait en boucle toutes les 40 ms, rechargeait les mêmes images et rejouait les
  // animations sans fin. Deux garde-fous : l'observateur est débranché pendant nos propres
  // modifications, et une signature évite de retravailler une page déjà traitée.
  let t0, obs = null, pendant = false, signature = '';
  // La signature inclut le nombre de blocs que nous avons nous-mêmes ajoutés : si le routeur
  // historique re-rend la page et les efface, la signature change et le travail est refait.
  // Sans cela, une passe lancée trop tôt (avant que la fiche produit ne soit dans la page) figeait
  // la signature et les ajouts n'arrivaient jamais.
  const sig = (m) => route() + '|' + m.children.length + '|' + (m.firstElementChild?.className || '')
    + '|' + m.querySelectorAll('[class*="cdx-"]').length;
  function brancher() {
    const m = main();
    if (!obs || !m) return;
    obs.disconnect();
    obs.observe(m, { childList: true });
  }
  function run(force) {
    const m = main();
    if (!m || pendant) return;
    if (!force && sig(m) === signature) return;  // rien de neuf : on ne retouche à rien
    pendant = true;
    if (obs) obs.disconnect();
    const p = route(), qs = (location.hash.split('?')[1] || '');
    try {
      if (p === '/' || p === '') enhanceHome(m);
      else { D.body.classList.remove('cd-home'); $('.cdx-buybar')?.remove(); }
      if (p.startsWith('/produit/')) enhanceProduct(m, decodeURIComponent(p.slice(9)));
      if (p === '/boutique' || p === '/offres') enhanceShop(m, qs);
      reveal(m); counters(m); eclairerSombres(m);
      // Plusieurs passes : juste après le rendu, puis une fois les images et polices arrivées.
      [0, 250, 900, 2000].forEach((d) => setTimeout(() => revealSafety(main()), d));
    } catch (e) { console.warn('cd-ui', e); }
    finally {
      signature = sig(m);
      pendant = false;
      // On se rebranche à la frame suivante, une fois nos propres mutations digérées, pour continuer
      // à détecter les vrais changements de page produits par le routeur historique.
      requestAnimationFrame(brancher);
    }
  }
  addEventListener('scroll', () => revealSafety(main()), { passive: true });
  addEventListener('resize', () => revealSafety(main()), { passive: true });
  if (main()) {
    obs = new MutationObserver(() => { clearTimeout(t0); t0 = setTimeout(run, 40); });
    brancher();
  }
  // Changement de page : le routeur historique peut mettre un instant à poser le nouveau contenu.
  // On repasse donc plusieurs fois, sans risque de boucle grâce à la signature ci-dessus.
  addEventListener('hashchange', () => {
    clearTimeout(t0);
    // Passes non forcées : la signature contient la route, elle a donc déjà changé. Les passes
    // suivantes ne travaillent que si le contenu a réellement bougé entre-temps.
    [60, 300, 900].forEach((d) => setTimeout(run, d));
  });
  // Premier affichage : le routeur historique peut poser le contenu de l'accueil pendant que nous
  // travaillons (l'observateur est alors débranché), et la page restait recomposée à moitié jusqu'à
  // ce que le visiteur change de page. On repasse donc plusieurs fois au démarrage ; la signature
  // empêche tout travail inutile.
  const demarrer = () => { run(true); [250, 700, 1500, 2600].forEach((d) => setTimeout(run, d)); };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', demarrer); else setTimeout(demarrer, 0);
})();

/* =====================================================================================================
   Logo choisi dans l'administration (onglet « Logo ») : appliqué à chaque affichage de la page.
   Le code historique cherchait le logo dans window.C, qui n'existe pas (C est une variable interne) :
   le logo personnalisé était donc enregistré mais jamais affiché. Ici on lit C directement.
   ===================================================================================================== */
(() => {
  const logoPerso = () => { try { return (C && C.images && C.images.Logo) || ''; } catch (_) { return ''; } };
  const appliquer = () => {
    const u = logoPerso();
    if (!u) return;
    document.querySelectorAll('img[alt="CONSOL DÉPÔT"], .logo img').forEach((i) => {
      if (i.getAttribute('src') !== u) { i.setAttribute('src', u); i.removeAttribute('srcset'); }
    });
  };
  let attente = false;
  new MutationObserver(() => {
    if (attente) return;
    attente = true;
    requestAnimationFrame(() => { attente = false; appliquer(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  appliquer();
  [300, 900, 2000, 4000].forEach((d) => setTimeout(appliquer, d));
})();
