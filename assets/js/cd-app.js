/* =====================================================================================================
   CONSOL DÉPÔT — couche applicative de la refonte (2026-12)
   Script classique chargé en dernier (defer) : il partage la portée globale du site historique (C, cart, step,
   nr, nw, lines, live, CODE, route…) et ajoute :
   - commande + paiement v2 (place_order + create-checkout avec jeton), repli automatique sur l'ancien parcours ;
   - page de résultat / suivi sécurisé #/commande/NUMÉRO?t=JETON fondée sur l'état serveur (jamais sur l'URL de retour) ;
   - panier conservé entre deux visites ; moyens de paiement affichés = ceux réellement activés (réglages) ;
   - avis clients réels (achat vérifié, modérés) à la place des avis de démonstration ;
   - hygiène du contenu (aucun texte de démonstration affiché) ; formulaires contact / newsletter reliés à Supabase ;
   - scènes de l'accueil et motion maîtrisé (prefers-reduced-motion respecté) ; données structurées Product.
   ===================================================================================================== */
(() => {
  'use strict';
  const D = document, W = window;
  const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const euros = (cents) => (Number(cents || 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  const sb = () => (W.CLOUD && W.CLOUD.sb) || null;
  const CFG = W.CD_CONFIG || {};
  const RM = () => W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem('cd_' + k)); return v ?? d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem('cd_' + k, JSON.stringify(v)); } catch (_) { /* navigation privée */ } },
  };
  // Accès aux liaisons globales du site historique (déclarées par ses scripts classiques)
  const g = (name) => {
    try {
      switch (name) {
        case 'C': return C; case 'cart': return cart; case 'step': return step; case 'code': return code;
        case 'CODE': return CODE; case 'live': return live; case 'lines': return lines; case 'nr': return nr;
        case 'nw': return nw; case 'route': return route; case 'placeOrder': return placeOrder; case 'hd': return hd; case 'reveal': return reveal;
        default: return undefined;
      }
    } catch (_) { return undefined; }
  };
  const I = (d, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>',
    spin: '<path d="M12 3a9 9 0 1 0 9 9"/>',
    truck: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17" r="1.6"/><circle cx="17" cy="17" r="1.6"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  };

  // ---------------------------------------------------------------------------------------------------
  // 1. Réglages publics (moyens de paiement, identité de la boutique, URL canonique)
  // ---------------------------------------------------------------------------------------------------
  let SET = { payment_methods: ['card', 'klarna'], company: {}, site_url: '' };
  W.CD_SETTINGS = SET;
  let PREVIEW = false;
  async function loadSettings() {
    const c = sb();
    if (!c) return;
    try {
      const r = await c.from('site_content').select('value').eq('key', 'settings').maybeSingle();
      if (r && r.data && r.data.value) { SET = Object.assign({}, SET, r.data.value); W.CD_SETTINGS = SET; }
      // Aperçu du brouillon du studio : lisible uniquement par un administrateur connecté (règles RLS)
      if (/[?&]apercu=studio\b/.test(location.search)) {
        const d = await c.from('site_content').select('value').eq('key', 'settings_draft').maybeSingle();
        if (d && d.data && d.data.value && d.data.value.studio) { SET.studio = d.data.value.studio; PREVIEW = true; }
      }
    } catch (_) { /* réglages par défaut */ }
  }

  // Libellés des moyens de paiement réellement proposés (filtrés ensuite par Stripe selon l'éligibilité)
  const PM_INFO = {
    card: { name: 'Carte bancaire', sub: 'CB, Visa, Mastercard. Apple Pay sur appareil compatible.', logos: [['visa', 'Visa'], ['mastercard', 'Mastercard']] },
    klarna: { name: 'Klarna', sub: 'Paiement fractionné selon éligibilité, proposé par Klarna sur la page de paiement.', txt: 'Klarna' },
    paypal: { name: 'PayPal', sub: 'Avec ton compte PayPal.', txt: 'PayPal' },
    link: { name: 'Link', sub: 'Paiement express Stripe.', txt: 'Link' },
    bancontact: { name: 'Bancontact', sub: 'Pour les cartes belges.', txt: 'Bancontact' },
    ideal: { name: 'iDEAL', sub: 'Pour les banques néerlandaises.', txt: 'iDEAL' },
    eps: { name: 'EPS', sub: 'Pour les banques autrichiennes.', txt: 'EPS' },
  };
  const methods = () => {
    const l = (Array.isArray(SET.payment_methods) ? SET.payment_methods : ['card']).filter((m) => PM_INFO[m]);
    return l.includes('card') ? l : ['card', ...l];
  };
  const payNames = () => {
    const n = methods().map((m) => (m === 'card' ? 'carte bancaire (CB, Visa, Mastercard), Apple Pay sur appareil compatible' : PM_INFO[m].name));
    return n.length > 1 ? n.slice(0, -1).join(', ') + ' ou ' + n.at(-1) : n[0];
  };
  function payBlock(compact) {
    const chips = [];
    for (const m of methods()) {
      const i = PM_INFO[m];
      if (i.logos) i.logos.forEach(([f, a]) => chips.push(`<li><img src="assets/pay/${f}.svg" alt="${a}" width="72" height="40" loading="lazy" decoding="async"></li>`));
      else chips.push(`<li><span class="cd-pay-txt">${esc(i.txt)}</span></li>`);
      if (m === 'card') chips.push('<li><img src="assets/pay/applepay.svg" alt="Apple Pay" width="72" height="40" loading="lazy" decoding="async"></li>');
    }
    return `<div class="bx-pay cd-pay${compact ? ' ft' : ''}" data-cdx="1" role="group" aria-label="Moyens de paiement">
      <p class="cd-pay-t">${I(ICON.lock)}<span>Paiement sécurisé par Stripe : ${esc(payNames())}.</span></p>
      <ul class="cd-pay-l">${chips.join('')}</ul>${compact ? '' : '<small>Le moyen de paiement se choisit sur la page sécurisée de Stripe. Nous ne voyons ni ne conservons tes données bancaires.</small>'}</div>`;
  }
  W.CDX = Object.assign(W.CDX || {}, { payNames, payBlock });

  // ---------------------------------------------------------------------------------------------------
  // 2. Hygiène du contenu : aucun texte de démonstration, aucun faux avis n'est affiché
  // ---------------------------------------------------------------------------------------------------
  // Nettoyage des textes de démonstration : fait à la source par assets/js/cd-clean.js (chargé avant le code historique).
  // Repli : un contenu arrivé par un autre chemin (cache du navigateur) est nettoyé ici, puis la page est redessinée.
  function cleanContent() { if (typeof window.CDX_CLEAN === 'function') window.CDX_CLEAN(g('C')); }

  // ---------------------------------------------------------------------------------------------------
  // 3. Panier conservé (rechargement, retour depuis Stripe, autre onglet)
  // ---------------------------------------------------------------------------------------------------
  let lastCart = '';
  function saveCart() {
    const c = g('cart');
    if (!c || typeof c !== 'object') return;
    const j = JSON.stringify(c);
    if (j !== lastCart) { lastCart = j; store.set('cart', { at: Date.now(), items: c }); }
  }
  function restoreCart() {
    const s = store.get('cart', null), c = g('cart');
    if (!s || !s.items || !c || Object.keys(c).length) return false;
    if (Date.now() - (s.at || 0) > 30 * 864e5) return false; // panier conservé 30 jours
    const C = g('C'), ok = {};
    for (const [id, q] of Object.entries(s.items)) if (C && C.products && C.products.some((p) => p.id === id) && q > 0 && q <= 20) ok[id] = q;
    if (!Object.keys(ok).length) return false;
    try { cart = ok; } catch (_) { return false; }
    lastCart = JSON.stringify(ok);
    return true;
  }
  function clearCart() { try { cart = {}; } catch (_) { /* */ } store.set('cart', { at: Date.now(), items: {} }); lastCart = '{}'; }

  // ---------------------------------------------------------------------------------------------------
  // 4. Commande et paiement (v2) avec repli automatique sur l'ancien parcours si le serveur n'est pas encore à jour
  // ---------------------------------------------------------------------------------------------------
  const ERR = {
    email_invalide: 'Ton adresse e-mail n’est pas valide : corrige-la à l’étape Livraison.',
    nom_requis: 'Ton nom est requis : renseigne-le à l’étape Livraison.',
    adresse_invalide: 'Ton adresse de livraison est incomplète : vérifie l’étape Livraison.',
    pays_non_livre: 'Nous ne livrons pas encore ce pays. Choisis la France ou un pays de l’Union européenne.',
    cgv_requises: 'Pour commander, coche la case d’acceptation des conditions générales de vente.',
    panier_vide: 'Ton panier est vide.',
    code_promo_invalide: 'Le code promo n’est plus valable : retire-le puis réessaie.',
    stock_insuffisant: 'Un article n’est plus disponible en quantité suffisante : vérifie ton panier.',
    produit_introuvable: 'Un article de ton panier n’est plus au catalogue : retire-le puis réessaie.',
    produit_indisponible: 'Un article de ton panier n’est momentanément plus en vente : retire-le puis réessaie.',
    quantite_invalide: 'Une quantité de ton panier n’est pas valide.',
    trop_de_requetes: 'Trop de tentatives en peu de temps. Patiente quelques minutes puis réessaie.',
    catalogue_indisponible: 'La boutique est momentanément indisponible : réessaie dans un instant.',
    montant_trop_faible: 'Le montant de la commande est trop faible pour un paiement en ligne.',
    acces_refuse: 'Cette action n’est pas autorisée avec ce compte.',
  };
  const errMsg = (m) => { m = String(m || ''); const k = Object.keys(ERR).find((x) => m.includes(x)); return k ? ERR[k] : null; };
  const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, j) => { t = setTimeout(() => j(new Error('delai_depasse')), ms); })]).finally(() => clearTimeout(t)); };
  const missingFn = (e) => /PGRST202|Could not find the function|function .* does not exist|404/i.test(String((e && (e.code || '')) + ' ' + (e && (e.message || e.hint || '')) + ' ' + (e && e.status)));

  function rememberOrder(o) {
    const l = store.get('orders', []).filter((x) => x.number !== o.number);
    l.unshift({ number: o.number, token: o.token || null, total_cents: o.total_cents, at: Date.now() });
    store.set('orders', l.slice(0, 20));
  }

  let placing = false;
  async function placeOrderV2(btn) {
    if (placing) return;
    const box = btn && btn.closest('.csum, .cgrid, .cartw');
    const say = (m, ok) => {
      let p = box && box.querySelector('.operr');
      if (box && !p) { p = D.createElement('p'); p.className = 'note operr'; p.setAttribute('role', 'alert'); (box.querySelector('.cbtn') || box).before(p); }
      if (p) { p.textContent = m || ''; p.style.color = ok ? '' : 'var(--cd-red-text)'; } else if (m) alert(m);
    };
    const lines = g('lines'), nr = g('nr'), nw = g('nw');
    const L = typeof lines === 'function' ? lines() : [];
    const client = typeof nr === 'function' ? nr('client', {}) : {};
    if (!L.length) return say(ERR.panier_vide);
    const cg = D.getElementById('cgvok');
    if (!cg || !cg.checked) { const b = cg && cg.closest('.cgvb'); if (b) b.classList.add('cgv-ko'); if (cg) cg.focus(); return say(ERR.cgv_requises); }
    if (!CFG.PAY_LIVE) return say('Le paiement en ligne n’est pas encore ouvert. Aucune commande n’a été enregistrée.');
    const c = sb();
    if (!c) return say('Le service de commande ne répond pas (bloqueur de publicités ou connexion coupée ?). Réessaie.');
    placing = true;
    const label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Enregistrement de la commande…'; }
    say('', true);
    const code = String(g('code') || '').trim().toUpperCase(), CODE = g('CODE'), live = g('live');
    const promo = code && code === CODE && typeof live === 'function' && live() ? CODE : null;
    const shipping = { adresse: client['Adresse'] || '', code_postal: client['Code postal'] || '', ville: client['Ville'] || '', pays: client['Pays'] || 'France',
      cgv_acceptees: { version: '2026-12-12', le: new Date().toISOString() } };
    const items = L.map((l) => ({ slug: l.p.id, qty: l.qty }));
    let order = null, v2 = true;
    try {
      let r = await withTimeout(c.rpc('place_order', { p_items: items, p_email: (client['E-mail'] || '').trim(), p_name: (client['Nom complet'] || '').trim(), p_shipping: shipping, p_promo: promo, p_test: false }), 20000);
      if (r.error && missingFn(r.error)) { // serveur pas encore migré : parcours historique
        v2 = false;
        r = await withTimeout(c.rpc('create_order', { p_items: items, p_email: (client['E-mail'] || '').trim(), p_name: (client['Nom complet'] || '').trim(), p_shipping: shipping, p_promo: promo }), 20000);
      }
      if (r.error) throw r.error;
      const o = Array.isArray(r.data) ? r.data[0] : r.data;
      if (!o || !o.o_number) throw new Error('reponse_vide');
      order = { id: o.o_id, number: o.o_number, token: o.o_token || null, total_cents: o.o_total_cents };
      rememberOrder(order);
      try { const cmd = nr('cmd', []).filter((x) => x.id !== order.number); nw('cmd', [{ id: order.number, date: new Date().toLocaleDateString('fr-FR'), total: order.total_cents / 100, s: 0, c: client, items: L.map((l) => ({ n: l.p.name, q: l.qty })), sb: 1 }, ...cmd]); } catch (_) { /* */ }
      if (btn) btn.textContent = 'Ouverture du paiement sécurisé…';
      try { nw('cartpend', g('cart')); } catch (_) { /* */ }
      const f = await withTimeout(c.functions.invoke('create-checkout', { body: { order_id: order.id, site_url: location.href.split('#')[0], token: order.token, v: v2 ? 2 : undefined } }), 25000);
      const url = f && f.data && f.data.url;
      if (!url) {
        let code2 = '';
        try { code2 = f && f.error && f.error.context && (await f.error.context.json()).error; } catch (_) { /* */ }
        throw new Error('paiement_indisponible:' + (code2 || ''));
      }
      location.assign(url);
    } catch (x) {
      const m = String((x && (x.message || x.code)) || x);
      if (/paiement_indisponible/.test(m) && order) {
        say(`Ta commande ${order.number} est enregistrée mais le paiement en ligne ne répond pas. Réessaie dans quelques minutes depuis le lien ci-dessous, ou contacte-nous.`);
        if (order.token) { const a = D.createElement('a'); a.className = 'btn ghost'; a.href = `#/commande/${order.number}?t=${order.token}`; a.textContent = 'Voir ma commande et réessayer'; box && box.querySelector('.operr')?.after(a); }
      } else say(errMsg(m) || (/failed to fetch|load failed|network/i.test(m) ? 'Connexion impossible (réseau coupé ou bloqueur de publicités). Réessaie.' : m === 'delai_depasse' ? 'Le serveur met trop de temps à répondre. Vérifie ta connexion, puis regarde dans Mes commandes avant de réessayer.' : 'La commande n’a pas pu être envoyée. Réessaie dans un instant.'));
      if (btn) { btn.disabled = false; btn.textContent = label; }
    } finally { placing = false; }
  }

  // Reprise du paiement d'une commande existante (jeton du lien de suivi)
  async function payAgain(number, token, btn) {
    const c = sb();
    if (!c) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Ouverture du paiement…'; }
    try {
      const f = await c.functions.invoke('create-checkout', { body: { order_number: number, token, v: 2, site_url: location.href.split('#')[0] } });
      if (f.data && f.data.url) return location.assign(f.data.url);
      throw new Error('indisponible');
    } catch (_) {
      if (btn) { btn.disabled = false; btn.textContent = 'Réessayer le paiement'; }
      const p = btn && btn.parentElement;
      if (p && !p.querySelector('.cd-alert')) p.insertAdjacentHTML('afterend', '<p class="cd-alert cd-alert-ko" role="alert">Le paiement ne peut pas être relancé pour le moment. Réessaie dans quelques minutes ou contacte-nous en indiquant ton numéro de commande.</p>');
    }
  }

  // ---------------------------------------------------------------------------------------------------
  // 5. Page « Ma commande » : résultat de paiement et suivi fondés sur l'état serveur
  // ---------------------------------------------------------------------------------------------------
  const STEPS = [['confirmed', 'Commande confirmée'], ['preparing', 'En préparation'], ['shipped', 'Expédiée'], ['out_for_delivery', 'En cours de livraison'], ['delivered', 'Livrée']];
  let pollTimer = null;
  function orderView(o, ctx) {
    const ps = o.payment_status, st = o.status, fromStripe = ctx.fromStripe, elapsed = ctx.elapsed;
    let tone = 'cd-wait', icon = ICON.clock, eyebrow = 'Commande ' + esc(o.number), title, text, actions = '';
    if (ps === 'paid' || ps === 'partially_refunded') {
      tone = 'cd-ok'; icon = ICON.check; title = st === 'delivered' ? 'Commande livrée' : st === 'shipped' || st === 'out_for_delivery' ? 'Ta commande est en route' : 'Merci, ta commande est confirmée';
      text = st === 'confirmed' || st === 'preparing' ? 'Le paiement est confirmé par notre prestataire. Un e-mail récapitulatif t’est envoyé. Nous préparons ton colis.' : 'Le paiement est confirmé. Suis l’avancement ci-dessous.';
    } else if (ps === 'refunded') {
      tone = 'cd-wait'; title = 'Commande remboursée'; text = `Un remboursement de ${euros(o.refunded_cents)} a été effectué sur ton moyen de paiement d’origine.`;
    } else if (ps === 'processing') {
      title = 'Paiement en cours de vérification'; text = 'Ta banque ou ton moyen de paiement demande une validation. La commande sera confirmée dès que le paiement sera accepté : tu recevras un e-mail. Aucun colis n’est préparé avant.';
      icon = ICON.spin;
    } else if (ps === 'failed' || st === 'cancelled') {
      tone = 'cd-ko'; icon = ICON.x; title = 'Paiement non abouti';
      text = 'La commande n’a pas été validée et ne sera pas expédiée. Ton panier est conservé sur cet appareil.';
      actions = o.payable ? '<button class="btn" data-cd-pay>Réessayer le paiement</button><a class="btn ghost" href="#/panier">Revenir au panier</a>' : '<a class="btn" href="#/panier">Revenir au panier</a>';
    } else { // pending
      if (fromStripe && elapsed < 90000) { title = 'Nous vérifions ton paiement…'; text = 'Cela prend généralement quelques secondes. Cette page se met à jour toute seule : ne relance pas le paiement.'; icon = ICON.spin; }
      else { title = 'En attente de paiement'; text = 'Cette commande est enregistrée mais le paiement n’a pas été reçu.'; actions = o.payable ? '<button class="btn" data-cd-pay>Payer maintenant</button><a class="btn ghost" href="#/panier">Revenir au panier</a>' : ''; }
    }
    const items = (o.items || []).map((i) => `<li><span>${esc(i.name)} <small class="cd-note">× ${i.quantity}</small></span><b>${euros(i.unit_price_cents * i.quantity)}</b></li>`).join('');
    const sums = `<li><span>Sous-total</span><b>${euros(o.subtotal_cents)}</b></li>${o.discount_cents > 0 ? `<li class="cd-disc"><span>Remise${o.promo_code ? ' ' + esc(o.promo_code) : ''}</span><b>−${euros(o.discount_cents)}</b></li>` : ''}<li><span>Livraison</span><b>${o.shipping_cents > 0 ? euros(o.shipping_cents) : 'Offerte'}</b></li><li class="cd-total"><span>Total TTC</span><b>${euros(o.total_cents)}</b></li>`;
    const idx = STEPS.findIndex(([k]) => k === st);
    const timeline = ps === 'paid' || ps === 'partially_refunded' ? `<div class="cd-card"><h2>Suivi</h2><ol class="cd-timeline">${STEPS.map(([, l], i) => `<li class="${i < idx ? 'cd-done' : i === idx ? 'cd-done cd-now' : ''}"><span>${l}</span></li>`).join('')}</ol>${o.carrier || o.tracking_number ? `<p class="cd-note">${o.carrier ? 'Transporteur : <b>' + esc(o.carrier) + '</b>. ' : ''}${o.tracking_number ? 'Numéro de suivi : <b>' + esc(o.tracking_number) + '</b>' : ''}</p>` : ''}${o.tracking_url && /^https:\/\//.test(o.tracking_url) ? `<a class="btn ghost" href="${esc(o.tracking_url)}" target="_blank" rel="noopener">${I(ICON.truck)} Suivre le colis</a>` : ''}</div>` : '';
    const where = o.shipping ? [o.shipping.code_postal, o.shipping.ville, o.shipping.pays].filter(Boolean).map(esc).join(' ') : '';
    return `<div class="cd-order">
      ${o.is_test ? '<p class="cd-test-banner" role="note">Commande de TEST : paiement en mode test Stripe, rien ne sera expédié.</p>' : ''}
      <section class="cd-hero ${tone}" aria-live="polite">
        <div class="cd-status-ic">${I(icon, icon === ICON.spin ? 'cd-spin' : '')}</div>
        <span class="cd-eyebrow">${eyebrow} · ${new Date(o.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
        <h1>${title}</h1><p>${text}</p>
        ${actions ? `<div class="cd-actions">${actions}</div>` : ''}
      </section>
      <div class="cd-grid2">
        <div class="cd-card"><h2>Récapitulatif</h2><ul class="cd-lines">${items}</ul><ul class="cd-lines" style="margin-top:.8rem">${sums}</ul></div>
        ${timeline || `<div class="cd-card"><h2>Livraison</h2><p class="cd-note">${where ? 'Livraison prévue à : <b>' + where + '</b>. ' : ''}Délai annoncé après expédition : 48 à 72 h ouvrables en France, 3 à 7 jours ouvrables dans l’Union européenne.</p><p class="cd-note">Une question ? <a href="#/contact">Contacte-nous</a> en indiquant le numéro <b>${esc(o.number)}</b>.</p></div>`}
      </div>
      ${timeline ? `<p class="cd-note" style="margin-top:1rem">Une question ? <a href="#/contact">Contacte-nous</a> en indiquant le numéro <b>${esc(o.number)}</b>. Garde ce lien : il te permet de suivre ta commande sans compte.</p>` : ''}
    </div>`;
  }
  async function renderOrderPage(number, token, fromStripe) {
    const main = $('#main');
    if (!main) return;
    clearTimeout(pollTimer);
    const started = Date.now();
    main.innerHTML = `<div class="cd-order"><section class="cd-hero cd-wait"><div class="cd-status-ic">${I(ICON.spin, 'cd-spin')}</div><span class="cd-eyebrow">Commande ${esc(number)}</span><h1>Chargement de ta commande…</h1><p>Nous interrogeons notre serveur pour connaître l’état exact du paiement.</p></section></div>`;
    const c = sb();
    const tick = async () => {
      if (!location.hash.startsWith('#/commande/')) return;
      let o = null, err = null;
      try { const r = await c.rpc('order_status_public', { p_number: number, p_token: token }); if (r.error) err = r.error; else o = r.data; } catch (e) { err = e; }
      if (err && missingFn(err)) {
        main.innerHTML = `<div class="cd-order"><section class="cd-hero cd-wait"><div class="cd-status-ic">${I(ICON.clock)}</div><span class="cd-eyebrow">Commande ${esc(number)}</span><h1>Paiement en cours de vérification</h1><p>La confirmation s’affichera dans ton espace client et par e-mail dès que notre prestataire de paiement nous l’aura transmise.</p><div class="cd-actions"><a class="btn" href="#/suivi">Suivre ma commande</a></div></section></div>`;
        return;
      }
      if (!o) {
        main.innerHTML = `<div class="cd-order"><section class="cd-hero cd-ko"><div class="cd-status-ic">${I(ICON.x)}</div><span class="cd-eyebrow">Commande ${esc(number)}</span><h1>Commande introuvable</h1><p>Le lien de suivi est incomplet ou n’est plus valable. Vérifie le lien reçu par e-mail ou contacte-nous.</p><div class="cd-actions"><a class="btn" href="#/suivi">Rechercher une commande</a><a class="btn ghost" href="#/contact">Nous contacter</a></div></section></div>`;
        return;
      }
      if (o.payment_status === 'paid') { clearCart(); try { const nw = g('nw'); nw('cartpend', {}); } catch (_) { /* */ } }
      main.innerHTML = orderView(o, { fromStripe, elapsed: Date.now() - started });
      main.querySelector('[data-cd-pay]')?.addEventListener('click', (e) => payAgain(number, token, e.currentTarget));
      if ((o.payment_status === 'paid' || o.payment_status === 'partially_refunded') && !o.is_test) {
        $('.cd-order', main)?.insertAdjacentHTML('beforeend', withdrawBlock({ number: o.number, token }));
        bindWithdraw(main, { number: o.number, token });
      }
      try { const h = g('hd'); if (typeof h === 'function') h(); } catch (_) { /* */ }
      const waiting = o.payment_status === 'pending' || o.payment_status === 'processing';
      if (waiting && Date.now() - started < 10 * 60000) pollTimer = setTimeout(tick, Date.now() - started < 90000 ? 2500 : 15000);
    };
    if (!c) { main.innerHTML = '<div class="cd-order"><p class="cd-alert cd-alert-ko">Service momentanément indisponible. Réessaie dans un instant.</p></div>'; return; }
    tick();
  }

  // ---------------------------------------------------------------------------------------------------
  // 5b. Rétractation en ligne (C. consom. art. L. 221-21, depuis le 19/06/2026) : bouton dédié, confirmation,
  //     accusé de réception par e-mail (date, heure, contenu) envoyé par le serveur.
  // ---------------------------------------------------------------------------------------------------
  const WD_ERR = {
    commande_introuvable: 'Commande introuvable : vérifie le numéro et l’e-mail utilisé pour la commande.',
    commande_non_payee: 'Cette commande n’est pas payée : il n’y a rien à annuler (une commande non réglée est annulée automatiquement).',
    deja_remboursee: 'Cette commande est déjà intégralement remboursée.',
    trop_de_requetes: 'Trop de tentatives. Réessaie dans une heure, ou écris-nous depuis la page Contact en indiquant « rétractation ».',
    email_invalide: 'Adresse e-mail invalide.', nom_invalide: 'Indique ton nom.', numero_invalide: 'Numéro de commande invalide (ex. NY-000123).',
    details_requis: 'Précise les produits concernés.',
  };
  const MAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  function withdrawBlock(ctx) {
    const known = Boolean(ctx.token);
    return `<section class="cd-card cd-withdraw" aria-labelledby="cd-wd-h">
      <h2 id="cd-wd-h">Droit de rétractation</h2>
      <p class="cd-note">Tu disposes de 14 jours à compter de la réception de ta commande pour changer d’avis, sans justification ; tu peux aussi te rétracter dès maintenant, avant la livraison. Frais de retour à notre charge.</p>
      <button class="btn ghost" type="button" data-cd-wd-open aria-expanded="false" aria-controls="cd-wd-form">Renoncer au contrat ici</button>
      <form id="cd-wd-form" class="cd-wd-form" hidden novalidate>
        ${known ? `<input type="hidden" name="number" value="${esc(ctx.number)}"><p class="cd-note">Commande concernée : <b>${esc(ctx.number)}</b></p>` : `<label class="cd-field"><span class="cd-flabel">Numéro de commande</span><input class="field" name="number" required autocomplete="off" inputmode="text" placeholder="NY-000123"></label>`}
        <label class="cd-field"><span class="cd-flabel">Nom et prénom</span><input class="field" name="name" required autocomplete="name" maxlength="120"></label>
        <label class="cd-field"><span class="cd-flabel">${known ? 'E-mail pour recevoir l’accusé de réception (facultatif : sinon, celui de la commande)' : 'E-mail utilisé pour la commande (l’accusé de réception y est envoyé)'}</span><input class="field" type="email" name="email" ${known ? '' : 'required'} autocomplete="email" maxlength="254"></label>
        <fieldset class="cd-field cd-wd-scope"><legend class="cd-flabel">Ma rétractation porte sur</legend>
          <label><input type="radio" name="scope" value="tout" checked> toute la commande</label>
          <label><input type="radio" name="scope" value="partiel"> une partie des produits</label>
        </fieldset>
        <label class="cd-field" data-cd-wd-details hidden><span class="cd-flabel">Produits concernés</span><textarea class="field" name="details" maxlength="1000" rows="3"></textarea></label>
        <p class="cd-note">Aucun motif n’est demandé. En confirmant, tu exerces ton droit de rétractation pour cette commande.</p>
        <button class="btn" type="submit">Confirmer la rétractation</button>
        <p class="cd-wd-msg" role="status" aria-live="polite"></p>
      </form>
    </section>`;
  }
  function bindWithdraw(root, ctx) {
    const box = $('.cd-withdraw', root);
    if (!box || box.dataset.cdx === '1') return;
    box.dataset.cdx = '1';
    const f = $('form', box), open = $('[data-cd-wd-open]', box), msg = $('.cd-wd-msg', box);
    const say = (t, ko) => { msg.textContent = t; msg.classList.toggle('cd-ko-text', Boolean(ko)); };
    open.addEventListener('click', () => { f.hidden = false; open.hidden = true; open.setAttribute('aria-expanded', 'true'); const i = $('input:not([type=hidden])', f); if (i) i.focus(); });
    f.addEventListener('change', (e) => { if (e.target.name === 'scope') $('[data-cd-wd-details]', f).hidden = e.target.value !== 'partiel'; });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = new FormData(f);
      const number = String(d.get('number') || '').trim().toUpperCase(), name = String(d.get('name') || '').trim(), email = String(d.get('email') || '').trim();
      const scope = d.get('scope') === 'partiel' ? 'partiel' : 'tout', details = String(d.get('details') || '').trim();
      if (!/^[A-Z]{2,5}-[0-9]{4,9}$/.test(number)) return say(WD_ERR.numero_invalide, true);
      if (!name) return say(WD_ERR.nom_invalide, true);
      if (!ctx.token && !email) return say('Indique l’e-mail utilisé pour la commande.', true);
      if (email && !MAIL_RE.test(email)) return say(WD_ERR.email_invalide, true);
      if (scope === 'partiel' && !details) return say(WD_ERR.details_requis, true);
      const c = sb();
      if (!c) return say('Service momentanément indisponible. Réessaie dans un instant.', true);
      const btn = $('button[type=submit]', f); btn.disabled = true; say('Enregistrement de ta demande…');
      let r;
      try { r = await c.rpc('request_withdrawal', { p_number: number, p_token: ctx.token || null, p_email: email || null, p_name: name, p_scope: scope, p_details: details || null }); } catch (er) { r = { error: er }; }
      btn.disabled = false;
      if (r.error || !r.data || !r.data.ok) {
        const m = String((r.error && r.error.message) || '');
        const k = Object.keys(WD_ERR).find((x) => m.includes(x));
        return say(k ? WD_ERR[k] : 'La demande n’a pas pu être enregistrée. Réessaie, ou écris-nous depuis la page Contact en indiquant « rétractation » et ton numéro de commande.', true);
      }
      const at = new Date(r.data.recue_le);
      f.innerHTML = `<p class="cd-alert cd-alert-ok" role="status">Ta rétractation pour la commande <b>${esc(number)}</b> est enregistrée le ${at.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} à ${at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Un accusé de réception t’est envoyé par e-mail. Nous t’indiquons ensuite comment nous renvoyer les produits (frais de retour à notre charge).</p>`;
      $('.cd-alert', f).focus?.();
    });
  }
  function renderWithdrawPage() {
    const main = $('#main');
    if (!main) return;
    D.title = 'Renoncer au contrat (droit de rétractation) | CONSOL DÉPÔT';
    main.innerHTML = `<div class="cd-order"><section class="cd-hero cd-wait"><div class="cd-status-ic">${I(ICON.clock)}</div><span class="cd-eyebrow">Droit de rétractation</span><h1>Renoncer au contrat</h1><p>Tu peux te rétracter en ligne, gratuitement, pendant 14 jours à compter de la réception de ta commande (et dès la commande). Indique ta commande puis confirme : un accusé de réception t’est envoyé par e-mail.</p></section>${withdrawBlock({})}<p class="cd-note" style="margin-top:1rem">Tu peux aussi utiliser le lien de suivi reçu par e-mail, ou nous écrire (page <a href="#/contact">Contact</a>). Conditions : <a href="#/info/Retours">politique de retour</a>.</p></div>`;
    bindWithdraw(main, {});
    try { const h = g('hd'); if (typeof h === 'function') h(); } catch (_) { /* */ }
  }
  // Pied de page : accès permanent à la rétractation ; identité vérifiée de l'entreprise (Réglages de la console)
  function fixFooter() {
    const ft = $('#ft');
    if (!ft) return;
    const fle = $('.fle', ft);
    if (fle && !$('a[href="#/retractation"]', fle)) fle.insertAdjacentHTML('beforeend', '<a href="#/retractation">Renoncer au contrat</a>');
    const ret = $('a[href="#/info/Retours"]', ft);
    if (ret && !(ret.nextElementSibling && ret.nextElementSibling.getAttribute('href') === '#/retractation')) ret.insertAdjacentHTML('afterend', '<a href="#/retractation">Renoncer au contrat</a>');
    const co = SET.company || {}, fln = $('.fln', ft);
    if (co.verified && co.name && fln && fln.dataset.cdx !== '1') {
      fln.dataset.cdx = '1';
      fln.innerHTML = [['Société', co.name + (co.legal_form ? ' (' + co.legal_form + ')' : '')], ['Capital social', co.capital], ['SIRET', co.siret], ['Siège social', co.address]]
        .filter(([, v]) => v).map(([k, v]) => `<span><i>${esc(k)}</i>${esc(v)}</span>`).join('');
    }
  }

  // ---------------------------------------------------------------------------------------------------
  // 6. Avis clients réels (table reviews : achat vérifié + modération)
  // ---------------------------------------------------------------------------------------------------
  const revCache = new Map();
  async function fetchReviews(siteId) {
    const key = siteId || '*';
    if (revCache.has(key)) return revCache.get(key);
    const c = sb();
    const p = (async () => {
      if (!c) return [];
      try {
        // Avis ajoutés depuis la console : « scope » dit où ils s'affichent (product = ce produit, others = tous les autres, both = partout).
        // Si la colonne n'existe pas encore (migration non passée), on retombe sur la requête d'origine.
        const base = (cols) => c.from('reviews').select(cols).eq('status', 'approved').order('created_at', { ascending: false });
        const safeId = siteId && /^[A-Za-z0-9._-]+$/.test(siteId) ? siteId : null;
        const cols = 'id,site_id,rating,title,body,author_name,verified,created_at,scope';
        let r = safeId
          ? await base(cols).or(`site_id.eq.${safeId},scope.in.(both,others)`).limit(50)
          : await base(cols).limit(siteId ? 50 : 6);
        if (r.error) {
          let q = base('id,site_id,rating,title,body,author_name,verified,created_at').limit(siteId ? 50 : 6);
          if (siteId) q = q.eq('site_id', siteId);
          r = await q;
        }
        let list = r.error ? [] : (r.data || []);
        // « others » : visible partout sauf sur la fiche du produit d'origine
        if (siteId) list = list.filter((x) => x.scope !== 'others' || x.site_id !== siteId);
        // Les avis du produit lui-même passent d'abord, les avis « pour tous » complètent
        if (siteId) list = list.slice().sort((x, y) => (y.site_id === siteId) - (x.site_id === siteId));
        return list;
      } catch (_) { return []; }
    })();
    revCache.set(key, p);
    return p;
  }
  const stars = (n) => `<span class="cd-stars" aria-label="${n} sur 5">${'★'.repeat(n)}<span style="opacity:.3">${'★'.repeat(5 - n)}</span></span>`;
  const revCard = (r) => `<figure class="cd-rev">${stars(Math.max(1, Math.min(5, r.rating | 0)))}${r.title ? `<h3 style="margin:.4rem 0 0;font-size:1rem">${esc(r.title)}</h3>` : ''}<blockquote>${esc(r.body || '')}</blockquote><footer><b>${esc(r.author_name || 'Client')}</b>${r.verified ? '<span class="cd-verified">Achat vérifié</span>' : ''}<span>${new Date(r.created_at).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</span></footer></figure>`;

  async function productReviews(main, id) {
    const list = await fetchReviews(id);
    const n = list.length, avg = n ? list.reduce((t, r) => t + r.rating, 0) / n : 0;
    // Données structurées (Google) : seuls comptent les avis qui parlent vraiment de ce produit
    const own = list.filter((r) => r.site_id === id && r.scope !== 'others');
    const ownRv = { n: own.length, avg: own.length ? own.reduce((t, r) => t + r.rating, 0) / own.length : 0 };
    const kind = list.every((r) => r.verified) ? 'd’acheteurs vérifiés' : 'clients';
    // Note affichée dans l'en-tête de la fiche : réelle, ou retirée
    $$('.prate, button.prate', main).forEach((b) => { if (n) b.innerHTML = `${stars(Math.round(avg))} <b>${avg.toFixed(1).replace('.', ',')}</b> <span>${n} avis</span>`; else b.remove(); });
    if ($('.cd-reviews', main)) return ownRv; // déjà affiché (plusieurs passages après un même rendu)
    const sec = $('section.prv', main);
    const html = `<section class="cd-reviews wrap" aria-labelledby="cd-rv-t"><h2 id="cd-rv-t" class="bx">Avis clients</h2>${n
      ? `<p class="cd-note">${avg.toFixed(1).replace('.', ',')} / 5 sur ${n} avis ${kind}, publiés après modération.</p><div class="cd-grid2">${list.slice(0, 6).map(revCard).join('')}</div>`
      : '<div class="cd-rev-empty"><b>Pas encore d’avis sur ce produit.</b><span>Les avis sont réservés aux clients qui ont acheté le produit sur CONSOL DÉPÔT et sont publiés après vérification.</span></div>'}</section>`;
    if (sec) sec.outerHTML = html; else ($('.setup', main) || main.lastElementChild)?.insertAdjacentHTML('beforebegin', html);
    $$('[data-zoom]', main).forEach((z) => { if (z.closest('.rvx,.prv')) z.remove(); });
    return ownRv;
  }
  async function homeReviews(main) {
    const sec = $('section[data-bg="Avis"]', main);
    if (!sec || sec.dataset.cdx === '1') return;
    sec.dataset.cdx = '1';
    const list = await fetchReviews(null);
    if (!list.length) { sec.remove(); return; } // aucun faux avis : la scène n'apparaît qu'avec de vrais avis
    const wrap = $('.wrap', sec) || sec;
    wrap.innerHTML = `<h2 class="bx">Ils ont commandé chez nous</h2><p class="sub">Avis ${list.every((r) => r.verified) ? 'd’acheteurs vérifiés' : 'clients'}, publiés après modération.</p><div class="cd-grid2">${list.slice(0, 3).map(revCard).join('')}</div>`;
  }

  // ---------------------------------------------------------------------------------------------------
  // 7. Améliorations par page (appliquées après chaque affichage)
  // ---------------------------------------------------------------------------------------------------
  const NOPHOTO = `<svg viewBox="0 0 120 80" aria-hidden="true"><defs><linearGradient id="cdg" x1="0" x2="1"><stop offset="0" stop-color="#F4EAFF"/><stop offset="1" stop-color="#D1A8FF"/></linearGradient></defs><path fill="url(#cdg)" d="M30 18c-9 0-15 6-18 16l-7 24c-2 8 3 14 10 14 5 0 8-3 11-7l6-8h56l6 8c3 4 6 7 11 7 7 0 12-6 10-14l-7-24c-3-10-9-16-18-16-6 0-9 3-13 5H43c-4-2-7-5-13-5z"/><circle cx="35" cy="38" r="6" fill="#1F0C31"/><g fill="#1F0C31"><circle cx="85" cy="32" r="3.2"/><circle cx="92" cy="39" r="3.2"/><circle cx="85" cy="46" r="3.2"/><circle cx="78" cy="39" r="3.2"/></g></svg>`;
  function fixPlaceholders(root) {
    $$('.slot', root).forEach((s) => {
      if (s.dataset.cdx) return;
      s.dataset.cdx = '1';
      const name = s.querySelector('span')?.textContent || '';
      s.className = 'slot cd-nophoto';
      s.setAttribute('role', 'img');
      s.setAttribute('aria-label', name ? 'Visuel à venir : ' + name : 'Visuel à venir');
      s.innerHTML = NOPHOTO;
    });
  }
  function fixPayBlocks(root) {
    $$('.bx-pay', root).forEach((b) => { if (b.dataset.cdx !== '1') b.outerHTML = payBlock(b.classList.contains('ft')); });
    // Phrases historiques citant des moyens non activés (PayPal…) dans les listes de réassurance
    $$('ul.safe li, .perks li, .trust li', root).forEach((li) => { if (/simul|aucune carte/i.test(li.textContent)) li.textContent = '✓ Paiement sécurisé par Stripe'; });
  }
  // Champs de livraison : libellés visibles, saisie automatique, types adaptés (accessibilité et mobile)
  const FIELD_AC = { 'Nom complet': ['name', 'text'], 'E-mail': ['email', 'email'], 'Adresse': ['address-line1', 'text'],
    'Code postal': ['postal-code', 'text'], 'Ville': ['address-level2', 'text'], 'Pays': ['country-name', null] };
  function enhanceFields(root) {
    $$('[data-cl]', root).forEach((el) => {
      const k = el.dataset.cl, a = FIELD_AC[k];
      if (!a || el.dataset.cdf) return;
      el.dataset.cdf = '1';
      el.setAttribute('autocomplete', a[0]);
      if (a[1] && el.tagName === 'INPUT') el.type = a[1];
      el.required = true; el.setAttribute('aria-required', 'true');
      el.id = el.id || 'cdf-' + k.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase();
      const wrap = D.createElement('div'); wrap.className = 'cd-field';
      const lab = D.createElement('label'); lab.className = 'cd-flabel'; lab.htmlFor = el.id;
      lab.textContent = k === 'E-mail' ? 'E-mail (confirmation et suivi de commande)' : k;
      el.before(wrap); wrap.append(lab, el);
    });
  }
  function enhanceCart(main, qs) {
    const step = g('step');
    // Livraison et paiement sont désormais sur la même étape : les deux améliorations s'appliquent ensemble
    if (step >= 1 && step < 3) enhanceFields(main);
    if (step >= 1 && step < 3) {
      const box = $$('.cbox', main).find((b) => /Paiement/i.test(b.querySelector('h3')?.textContent || ''));
      if (box && !box.dataset.cdx) {
        box.dataset.cdx = '1';
        box.classList.add('cd-paybox');
        box.innerHTML = `<h3>Paiement sécurisé</h3>
          <p class="cd-note">Tu seras redirigé vers la page de paiement de Stripe, notre prestataire certifié. Les moyens réellement disponibles pour ta commande s’y affichent selon ton pays, ton appareil et le montant.</p>
          <div class="cd-methods">${methods().map((m) => { const i = PM_INFO[m]; return `<div class="cd-method"><span class="cd-mi${m === 'card' ? ' cd-card' : ''}">${m === 'card' ? I(ICON.card) : `<span class="cd-pay-txt">${esc(i.txt)}</span>`}</span><b>${esc(i.name)}</b><small>${esc(i.sub)}</small></div>`; }).join('')}</div>
          <p class="cd-secure">${I(ICON.lock)}<span>Paiement chiffré. Nous ne voyons ni ne conservons tes données bancaires. Montant débité en euros (EUR), TVA incluse.</span></p>`;
      }
      const btn = $('.csum .cbtn .btn[data-a="next"]', main);
      if (btn && CFG.PAY_LIVE && !btn.dataset.cdx) { btn.dataset.cdx = '1'; btn.textContent = 'Commander avec obligation de paiement'; }
    }
    const p = new URLSearchParams(qs || '');
    if (p.get('paiement') === 'annule' && !$('.cd-cancel', main)) {
      const num = p.get('commande');
      const known = num && store.get('orders', []).find((o) => o.number === num && o.token);
      ($('.cartw', main) || main).insertAdjacentHTML('afterbegin', `<div class="cd-alert cd-cancel" role="status" style="margin-bottom:1rem"><b>Paiement annulé.</b> Le paiement n’a pas été effectué et ton panier est conservé.${known ? ` Tu peux reprendre la commande <a href="#/commande/${esc(num)}?t=${esc(known.token)}">${esc(num)}</a> ou modifier ton panier.` : ''}</div>`);
    }
  }
  function enhanceProduct(main, id) {
    const C = g('C');
    const p = C && C.products && C.products.find((x) => x.id === id);
    $$('p.demo', main).forEach((e) => e.remove());
    // Variantes non sélectionnables : jamais affichées comme un choix possible
    $$('li, p, dd', main).forEach((e) => { if (/^\s*Variantes?\s*:/i.test(e.textContent) && e.children.length < 3) e.remove(); });
    if (main.dataset.cdRev !== id || !$('.cd-reviews', main)) {
      main.dataset.cdRev = id;
      productReviews(main, id).then((rv) => { if (p) productJsonLd(p, rv); });
    }
    // Galerie : flèches du clavier
    const gal = $('.gal', main);
    if (gal && !gal.dataset.cdx) {
      gal.dataset.cdx = '1';
      gal.setAttribute('tabindex', gal.getAttribute('tabindex') || '0');
      gal.setAttribute('aria-roledescription', 'galerie');
      gal.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const th = $$('.thumbs button', main); if (!th.length) return;
        const cur = Math.max(0, th.findIndex((b) => b.classList.contains('on')));
        const n = th[(cur + (e.key === 'ArrowRight' ? 1 : th.length - 1)) % th.length];
        e.preventDefault(); n.click(); requestAnimationFrame(() => $('.gal', main)?.focus());
      });
    }
  }
  function productJsonLd(p, rv) {
    $('#cd-ld-product')?.remove();
    const base = (SET.site_url || location.origin + location.pathname).replace(/#.*$/, '').replace(/\/?$/, '/');
    const url = base + 'produit/' + encodeURIComponent(p.id) + '/';
    const imgs = (p.images || []).filter((u) => /^https:\/\//.test(u)).slice(0, 4);
    const ld = {
      '@context': 'https://schema.org', '@graph': [{
        '@type': 'Product', name: p.name, sku: p.id, url, image: imgs.length ? imgs : undefined,
        description: String(p.desc || '').slice(0, 500) || undefined, category: p.cat || undefined,
        itemCondition: 'https://schema.org/NewCondition',
        brand: { '@type': 'Brand', name: /dualsense|playstation|ps5|ps vr2|pulse|portal/i.test(p.name) ? 'Sony' : 'CONSOL DÉPÔT' },
        offers: { '@type': 'Offer', url, priceCurrency: 'EUR', price: Number(p.price).toFixed(2), itemCondition: 'https://schema.org/NewCondition',
          priceValidUntil: new Date(Date.now() + 180 * 864e5).toISOString().slice(0, 10),
          availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          // Mêmes conditions que sur la page statique du produit : une seule vérité pour Google.
          shippingDetails: { '@type': 'OfferShippingDetails',
            shippingRate: { '@type': 'MonetaryAmount', value: '0', currency: 'EUR' },
            shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'FR' },
            deliveryTime: { '@type': 'ShippingDeliveryTime',
              handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
              transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 3, unitCode: 'DAY' } } },
          hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'FR',
            returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
            merchantReturnDays: 14, returnMethod: 'https://schema.org/ReturnByMail',
            returnFees: 'https://schema.org/FreeReturn' },
          seller: { '@type': 'Organization', name: 'CONSOL DÉPÔT', url: base } },
        aggregateRating: rv && rv.n ? { '@type': 'AggregateRating', ratingValue: rv.avg.toFixed(1), reviewCount: rv.n } : undefined,
      }, {
        '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Accueil', item: base },
          { '@type': 'ListItem', position: 2, name: 'Boutique', item: base + 'boutique/' },
          { '@type': 'ListItem', position: 3, name: p.name, item: url }],
      }],
    };
    const s = D.createElement('script'); s.type = 'application/ld+json'; s.id = 'cd-ld-product'; s.textContent = JSON.stringify(ld); D.head.appendChild(s);
    const canon = $('link[rel="canonical"]') || D.head.appendChild(Object.assign(D.createElement('link'), { rel: 'canonical' }));
    canon.href = url;
  }
  // Studio : ordre / visibilité des scènes et scènes média insérées (réglages publiés, ou brouillon en aperçu admin)
  // Fonds de scène du studio, exprimés avec les jetons du design system.
  // La clé historique « bleu » reste acceptée pour ne pas casser les scènes déjà enregistrées.
  const PRESET_BG = {
    nuit: 'linear-gradient(180deg,var(--cd-ink-2),var(--cd-ink))',
    violet: 'radial-gradient(70% 90% at 80% 20%,rgba(139,92,246,.4),transparent 65%),linear-gradient(180deg,var(--cd-ink-2),var(--cd-ink))',
    glace: 'radial-gradient(80% 90% at 20% 10%,rgba(196,181,253,.24),transparent 60%),linear-gradient(180deg,#1C1B26,var(--cd-ink))',
    promo: 'radial-gradient(60% 80% at 85% 10%,rgba(209,26,66,.3),transparent 65%),linear-gradient(180deg,#1C1016,var(--cd-ink))',
  };
  PRESET_BG.bleu = PRESET_BG.violet;
  const safeUrl = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>()]+$/.test(u) ? u : '');
  const safeLink = (u) => (typeof u === 'string' && /^(#\/[\w\-/?=&%.]*|https:\/\/[^\s"'<>]+)$/.test(u) ? u : '#/boutique');
  function sceneHtml(sc) {
    const img = safeUrl(sc.image), mob = safeUrl(sc.image_mobile), vid = safeUrl(sc.video);
    const h = Math.min(100, Math.max(40, parseInt(sc.height, 10) || 70)), ov = Math.min(80, Math.max(0, parseInt(sc.overlay, 10) || 0)) / 100;
    const focal = /^\d{1,3}% \d{1,3}%$/.test(sc.focal || '') ? sc.focal : '50% 50%';
    const anim = { fondu: 'cd-reveal', masque: 'cd-mask', profondeur: 'cd-reveal cd-scene-depth', aucune: '' }[sc.anim] ?? 'cd-reveal';
    const media = vid ? `<video class="cd-scene-media" src="${esc(vid)}" ${img ? `poster="${esc(img)}"` : ''} muted loop playsinline preload="none" data-cd-lazyvideo aria-hidden="true"></video>`
      : img ? `<picture>${mob ? `<source media="(max-width:700px)" srcset="${esc(mob)}">` : ''}<img class="cd-scene-media" src="${esc(img)}" alt="" loading="lazy" decoding="async" style="object-position:${focal}"></picture>` : '';
    return `<section class="cd-scene" data-scene="${esc(sc.id)}" style="--cd-scene-h:${h}vh;--cd-scene-ov:${ov};background:${PRESET_BG[sc.preset] || PRESET_BG.violet}">
      ${media}<div class="cd-scene-veil"></div><div class="wrap cd-scene-in ${anim}">${sc.title ? `<h2 class="cd-scene-t">${esc(sc.title)}</h2>` : ''}${sc.text ? `<p>${esc(sc.text)}</p>` : ''}${sc.cta ? `<a class="btn" href="${esc(safeLink(sc.link))}">${esc(sc.cta)}</a>` : ''}</div></section>`;
  }
  function applyStudio(main) {
    const st = SET.studio;
    if (!st || main.dataset.cdxStudio === String(st.published_at || st.saved_at || '1')) return;
    main.dataset.cdxStudio = String(st.published_at || st.saved_at || '1');
    if (Array.isArray(st.sections) && st.sections.length) {
      const secs = $$(':scope > section[data-bg]', main), byKey = new Map(secs.map((x) => [x.dataset.bg, x]));
      const anchor = secs.find((x) => x.dataset.bg === 'Hero') || secs[0];
      let prev = anchor;
      for (const s of st.sections) {
        const el = byKey.get(s.key);
        if (!el) continue;
        if (s.hidden) { el.hidden = true; el.classList.add('cd-hide'); continue; }
        if (el !== anchor && prev && prev !== el) prev.after(el);
        prev = el;
      }
    }
    if (Array.isArray(st.scenes)) for (const sc of st.scenes) {
      if (!sc || $(`[data-scene="${CSS.escape(String(sc.id))}"]`, main)) continue;
      const after = $(`:scope > section[data-bg="${CSS.escape(String(sc.after || ''))}"]`, main);
      (after || main.lastElementChild)?.insertAdjacentHTML('afterend', sceneHtml(sc));
    }
    if (PREVIEW && !$('.cd-preview-flag')) D.body.insertAdjacentHTML('beforeend', '<p class="cd-preview-flag" role="status">Aperçu du brouillon du studio : visible uniquement par toi.</p>');
    // Vidéos des scènes : chargées et lues seulement à l'écran, jamais si l'utilisateur limite les animations
    $$('[data-cd-lazyvideo]', main).forEach((v) => {
      if (RM() || !('IntersectionObserver' in W)) return;
      const o = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause(); }), { threshold: 0.25 });
      o.observe(v);
    });
  }
  function enhanceHome(main) {
    applyStudio(main);
    homeReviews(main);
    $$('.xrvs .rvx, p.rvx', main).forEach((e) => { if (/d[ée]monstration|fictif/i.test(e.textContent)) e.remove(); });
    scenes(main);
  }
  function enhanceTrack(main, qs) {
    // Ancien retour Stripe (#/suivi/NUMÉRO?paiement=ok) : message neutre, la confirmation dépend du serveur
    if (new URLSearchParams(qs || '').get('paiement') === 'ok') {
      const box = $('.cbox[role="status"]', main);
      if (box) box.innerHTML = '<h3>Paiement en cours de vérification</h3><p>La confirmation s’affiche ici et par e-mail dès que notre prestataire de paiement nous l’a transmise. Le suivi se met à jour automatiquement.</p>';
    }
  }

  // ---------------------------------------------------------------------------------------------------
  // 8. Scènes de l'accueil et motion maîtrisé
  // ---------------------------------------------------------------------------------------------------
  let io = null;
  function scenes(main) {
    if (RM() || !('IntersectionObserver' in W)) return;
    D.documentElement.classList.add('cd-motion');
    io = io || new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('cd-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    $$(':scope > section[data-bg] .wrap > p.sub, :scope > section[data-bg] .wrap > .sub, :scope > section[data-bg] .uni, :scope > section .why, :scope > section .cd-grid2, :scope > .cd-scene .cd-reveal, :scope > .cd-scene .cd-mask', main).forEach((el, i) => {
      if (el.classList.contains('cd-reveal')) return;
      el.classList.add('cd-reveal'); el.style.setProperty('--cd-d', (i % 3) * 0.06 + 's'); io.observe(el);
    });
    // Profondeur légère du visuel d'accueil (parallaxe limitée, transform uniquement)
    const hero = $('section.hero', main), vis = hero && $('.tilt img, .hg img, img', hero);
    if (vis && !vis.dataset.cdx) {
      vis.dataset.cdx = '1'; vis.classList.add('cd-depth');
      // Un seul écouteur pour toute la visite ; mesure uniquement quand le hero est à l'écran (IntersectionObserver)
      PX.hero = hero; PX.vis = vis; PX.on = true;
      PX.io = PX.io || new IntersectionObserver((es) => es.forEach((e) => { if (e.target === PX.hero) PX.on = e.isIntersecting; }));
      PX.io.disconnect(); PX.io.observe(hero);
      if (!PX.bound) {
        PX.bound = true;
        addEventListener('scroll', () => {
          if (PX.raf || !PX.on || !PX.hero || !PX.hero.isConnected) return;
          PX.raf = requestAnimationFrame(() => { PX.raf = 0; const r = PX.hero.getBoundingClientRect(); const y = Math.max(-1, Math.min(1, -r.top / Math.max(1, r.height))); PX.vis.style.transform = `translate3d(0,${(y * 28).toFixed(1)}px,0) scale(${(1 + y * 0.03).toFixed(3)})`; });
        }, { passive: true });
      }
    }
  }
  const PX = {};

  // ---------------------------------------------------------------------------------------------------
  // 9. Formulaires reliés à Supabase (contact, newsletter)
  // ---------------------------------------------------------------------------------------------------
  W.addEventListener('submit', async (e) => {
    const f = e.target;
    if (!(f instanceof HTMLFormElement)) return;
    const isContact = f.matches('[data-ct]'), isNl = f.dataset && f.dataset.f === 'nl';
    if (!isContact && !isNl) return;
    const c = sb();
    if (!c) return; // sans Supabase : comportement historique
    e.preventDefault(); e.stopImmediatePropagation();
    const btn = f.querySelector('button'), out = f.querySelector('.cto');
    const tell = (m, ok) => { if (out) { out.textContent = m; out.setAttribute('role', ok ? 'status' : 'alert'); } else if (!ok) alert(m); };
    if (btn) btn.disabled = true;
    try {
      if (isContact) {
        const d = new FormData(f);
        const row = { name: String(d.get('nom') || '').trim().slice(0, 120), email: String(d.get('email') || '').trim().slice(0, 200),
          order_number: String(d.get('commande') || '').trim().slice(0, 40) || null,
          message: ((d.get('sujet') ? '[' + d.get('sujet') + '] ' : '') + String(d.get('message') || '')).trim().slice(0, 5000) };
        if (!row.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email) || !row.message) { tell('Renseigne ton nom, une adresse e-mail valide et ton message.', false); return; }
        const r = await c.from('contact_messages').insert(row);
        if (r.error) throw r.error;
        f.reset(); tell('Message envoyé ✓ Nous te répondons par e-mail, en général sous 24 h ouvrées.', true);
      } else {
        const i = f.querySelector('input[type=email]');
        const email = String(i && i.value || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { tell('Adresse e-mail invalide.', false); return; }
        const r = await c.from('newsletter_subscribers').insert({ email });
        if (r.error && !/duplicate|23505/i.test(r.error.code + ' ' + r.error.message)) throw r.error;
        f.outerHTML = '<p class="card" role="status">Merci ! ✓ Ton inscription est enregistrée. Tu pourras te désinscrire à tout moment depuis chaque e-mail ou en nous écrivant.</p>';
      }
    } catch (x) {
      tell(errMsg(x && (x.message || x.code)) || 'L’envoi a échoué. Réessaie dans un instant.', false);
    } finally { if (btn) btn.disabled = false; }
  }, true);

  // ---------------------------------------------------------------------------------------------------
  // 10. Branchement sur le routeur historique
  // ---------------------------------------------------------------------------------------------------
  const parse = () => { const [path, qs] = (location.hash.slice(1) || '/').split('?'); return { path, qs: qs || '' }; };
  function enhance() {
    const main = $('#main');
    if (!main) return;
    const { path, qs } = parse();
    D.body.classList.toggle('cd-home', path === '/');
    fixPlaceholders(main); fixPlaceholders($('#ft') || D.body);
    fixPayBlocks(D.body);
    fixFooter();
    if (path === '/') enhanceHome(main);
    else if (path.startsWith('/produit/')) enhanceProduct(main, decodeURIComponent(path.slice(9)));
    else if (path === '/panier') enhanceCart(main, qs);
    else if (path.startsWith('/suivi/')) enhanceTrack(main, qs);
    else if (path === '/admin') enhanceAdmin(main);
    if (!path.startsWith('/produit/')) { $('#cd-ld-product')?.remove(); }
  }
  // Accès à la nouvelle console depuis l'administration historique (contenus, produits, images)
  function enhanceAdmin(main) {
    const h = $('.admin h2', main);
    if (!h || $('.cd-admin-link', main)) return;
    h.insertAdjacentHTML('afterend', '<p class="cd-alert cd-admin-link">Commandes, paiements, e-mails clients, avis, messages, paiement test à 0,50 €, studio de l’accueil et réglages : <a href="admin.html"><b>ouvrir la console d’administration</b></a>.</p>');
  }
  let pending = 0;
  const schedule = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; try { enhance(); } catch (e) { console.warn('cd-app', e); } }); };

  function hookRouter() {
    const orig = g('route');
    if (typeof orig !== 'function' || orig.__cd) return;
    const wrapped = function () {
      cleanContent();
      const { path, qs } = parse();
      if (path === '/retractation') {
        try { orig.apply(this, arguments); } catch (_) { /* en-tête et pied de page */ }
        renderWithdrawPage();
        schedule();
        return;
      }
      if (path.startsWith('/commande/')) {
        try { orig.apply(this, arguments); } catch (_) { /* en-tête et pied de page */ }
        const p = new URLSearchParams(qs);
        const num = decodeURIComponent(path.slice(10)).trim().toUpperCase();
        const tok = p.get('t') || (store.get('orders', []).find((o) => o.number === num) || {}).token;
        if (tok && /^[0-9a-f-]{36}$/i.test(tok)) renderOrderPage(num, tok, p.get('retour') === 'stripe');
        else $('#main').innerHTML = `<div class="cd-order"><section class="cd-hero cd-ko"><div class="cd-status-ic">${I(ICON.x)}</div><h1>Lien de suivi incomplet</h1><p>Utilise le lien reçu par e-mail, ou recherche ta commande avec son numéro et ton e-mail.</p><div class="cd-actions"><a class="btn" href="#/suivi">Rechercher ma commande</a></div></section></div>`;
        return;
      }
      const r = orig.apply(this, arguments);
      schedule();
      return r;
    };
    wrapped.__cd = true;
    try { route = wrapped; } catch (_) { /* page sans routeur */ }
    try { if (typeof placeOrder === 'function' && !placeOrder.__cd) { placeOrderV2.__cd = true; placeOrder = placeOrderV2; } } catch (_) { /* */ }
  }

  async function init() {
    hookRouter();
    await loadSettings();
    const C0 = g('C'), before = C0 ? JSON.stringify([C0.texts, C0.lists]) : '';
    cleanContent();
    const C1 = g('C'), changed = C1 && JSON.stringify([C1.texts, C1.lists]) !== before;
    const restored = restoreCart();
    if (changed || restored || location.hash.startsWith('#/commande/')) {
      // Nouvel affichage puis ré-armement des apparitions au défilement du site historique
      try { const r = g('route'); if (typeof r === 'function') r(); } catch (_) { /* */ }
      try { const rv = g('reveal'); if (typeof rv === 'function') rv(); } catch (_) { /* */ }
    }
    new MutationObserver(schedule).observe($('#main') || D.body, { childList: true });
    new MutationObserver(schedule).observe($('#ft') || D.body, { childList: true });
    setInterval(saveCart, 800);
    addEventListener('pagehide', saveCart);
    schedule();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();
