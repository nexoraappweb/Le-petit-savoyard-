/* CONSOL DÉPÔT — Console d'administration (refonte 2026-12)
   Interface uniquement : toutes les permissions sont vérifiées côté serveur (RLS Supabase, fonctions SQL is_admin(),
   fonction Edge admin-tools). Un compte non administrateur ne peut rien lire ni modifier, même en contournant l'interface. */
(() => {
  'use strict';
  const D = document, $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (c) => (Number(c || 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  const dt = (d) => d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const K = window.CD_CONFIG || {};
  const sb = window.supabase.createClient(K.SUPABASE_URL, K.SUPABASE_ANON_KEY);
  const main = $('#adm-main');
  let user = null, settings = null;

  const toast = (m, ko) => { const t = $('#adm-toast'); t.textContent = m; t.className = 'adm-toast on' + (ko ? ' ko' : ''); clearTimeout(t._t); t._t = setTimeout(() => (t.className = 'adm-toast'), 4200); };
  const fnErr = async (r) => { try { return (await r.error.context.json()).error; } catch (_) { return r.error && r.error.message; } };
  const PS = { pending: ['En attente de paiement', 'warn'], processing: ['Paiement en vérification', 'warn'], paid: ['Payée', 'ok'], failed: ['Paiement échoué', 'ko'], refunded: ['Remboursée', 'info'], partially_refunded: ['Remboursée partiellement', 'info'] };
  const ST = { confirmed: 'Confirmée', preparing: 'En préparation', shipped: 'Expédiée', out_for_delivery: 'En cours de livraison', delivered: 'Livrée', cancelled: 'Annulée' };
  const PAYLBL = { pending: 'en attente', processing: 'en vérification', paid: 'payée(s)', failed: 'échouée(s)', refunded: 'remboursée(s)', partially_refunded: 'remboursée(s) en partie' };
  const MAILLBL = { pending: 'en file', sending: 'en cours', sent: 'envoyé(s)', failed: 'en échec', cancelled: 'annulé(s)' };
  const fmtCounts = (o, L) => Object.entries(o || {}).map(([k, n]) => `${n} ${L[k] || k}`).join(' · ');
  const badge = (txt, tone) => `<span class="adm-badge ${tone || ''}">${esc(txt)}</span>`;

  async function guard() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.replace('admin-connexion.html?next=' + encodeURIComponent('admin.html')); return false; }
    user = session.user;
    const { data } = await sb.from('admins').select('user_id').maybeSingle();
    if (!data) { main.innerHTML = '<div class="cd-card"><h2>Accès réservé</h2><p class="cd-note">Ce compte n’a pas les droits administrateur.</p></div>'; return false; }
    return true;
  }
  async function loadSettings(key = 'settings') {
    const { data } = await sb.from('site_content').select('value').eq('key', key).maybeSingle();
    return data && data.value ? data.value : null;
  }

  // ------------------------------------------------------------------ Tableau de bord
  async function dash() {
    main.innerHTML = '<h1 class="adm-h">Tableau de bord</h1><p class="cd-note">Vérification de la configuration…</p>';
    const r = await sb.functions.invoke('admin-tools', { body: { action: 'diagnostics' } });
    let d = r.data;
    if (!d) {
      const { data: h } = await sb.rpc('admin_health');
      d = { base: h, indispo: await fnErr(r) };
    }
    const line = (ok, label, detail, warn) => `<li class="${ok ? 'ok' : warn ? 'warn' : 'ko'}"><b>${ok ? '✓' : warn ? '!' : '✕'} ${esc(label)}</b><span>${detail}</span></li>`;
    const b = d.base || {};
    const live = d.stripe_live || {}, test = d.stripe_test || {}, mail = d.email || {};
    main.innerHTML = `<h1 class="adm-h">Tableau de bord</h1>
      ${d.indispo ? `<p class="cd-alert cd-alert-ko">Outils serveur indisponibles (${esc(d.indispo)}) : la fonction « admin-tools » n’est peut-être pas encore déployée.</p>` : ''}
      <div class="adm-grid">
        <section class="cd-card"><h2>Paiement Stripe</h2><ul class="adm-checks">
          ${line(/live/.test(live.cle || ''), 'Clé Stripe de production', esc(live.cle || 'inconnue'))}
          ${line(live.secret_webhook, 'Signature du webhook (production)', live.secret_webhook ? 'Secret configuré : les événements non signés sont refusés.' : 'Secret STRIPE_WEBHOOK_SECRET absent : les paiements ne peuvent pas être confirmés tant qu’il manque.')}
          ${line(live.webhook && live.webhook.existe && !(live.webhook.evenements_manquants || []).length, 'Webhook Stripe (production)', live.webhook && live.webhook.verifie ? (live.webhook.existe ? ((live.webhook.evenements_manquants || []).length ? 'Événements à ajouter : ' + esc(live.webhook.evenements_manquants.join(', ')) : 'Point de terminaison actif.') : 'Aucun point de terminaison vers stripe-webhook.') : 'Non vérifié.', true)}
          ${line(/TEST/.test(test.cle || ''), 'Clé Stripe de TEST', esc(test.cle || 'absente'), true)}
          ${line(test.secret_webhook, 'Webhook de TEST', test.secret_webhook ? 'Configuré.' : '<button class="chip" data-act="setup-test">Créer le webhook de test</button>', true)}
        </ul></section>
        <section class="cd-card"><h2>E-mails clients</h2><ul class="adm-checks">
          ${line(mail.fournisseur && mail.fournisseur !== 'aucun', 'Fournisseur d’envoi', esc(mail.fournisseur || 'aucun'))}
          ${line(Boolean(mail.expediteur), 'Adresse d’expédition', esc(mail.expediteur || 'EMAIL_FROM non renseigné'))}
          ${line(!(b.emails_en_attente_fournisseur > 0), 'File d’envoi', `${b.emails_en_attente_fournisseur || 0} e-mail(s) en attente du fournisseur · ${esc(fmtCounts(b.emails, MAILLBL) || 'aucun e-mail')}`, true)}
        </ul><div class="cd-actions"><button class="btn ghost" data-act="test-mail">Envoyer un e-mail de test</button></div></section>
        <section class="cd-card"><h2>Base de données</h2><ul class="adm-checks">
          ${line((b.taches_planifiees || []).length >= 2, 'Tâches planifiées', esc((b.taches_planifiees || []).join(', ') || 'aucune'))}
          ${line(b.produit_test_actif, 'Produit de test 0,50 €', b.produit_test_actif ? 'Actif, invisible du public.' : 'Absent.')}
          ${line(!b.evenements_en_erreur, 'Événements Stripe en erreur', String(b.evenements_en_erreur || 0), true)}
          <li class="info"><b>Commandes réelles</b><span>${esc(fmtCounts(b.commandes, PAYLBL) || 'aucune')}</span></li>
          <li class="info"><b>Commandes de test</b><span>${b.commandes_test || 0}</span></li>
          <li class="${b.avis_a_moderer ? 'warn' : 'ok'}"><b>Avis à modérer</b><span>${b.avis_a_moderer || 0}</span></li>
          <li class="${b.messages_non_traites ? 'warn' : 'ok'}"><b>Messages non traités</b><span>${b.messages_non_traites || 0}</span></li>
        </ul></section>
      </div>`;
  }

  // ------------------------------------------------------------------ Commandes
  let showTest = false;
  async function orders() {
    main.innerHTML = '<h1 class="adm-h">Commandes</h1><p class="cd-note">Chargement…</p>';
    let q = sb.from('orders').select('id,number,created_at,email,customer_name,total_cents,refunded_cents,status,payment_status,is_test,carrier,tracking_number,tracking_url,track_token,promo_code,shipping_address,order_items(name,quantity,unit_price_cents)').order('created_at', { ascending: false }).limit(150);
    if (!showTest) q = q.eq('is_test', false);
    const { data, error } = await q;
    if (error) { main.innerHTML = `<h1 class="adm-h">Commandes</h1><p class="cd-alert cd-alert-ko">${esc(error.message)}</p>`; return; }
    const base = location.href.replace(/admin\.html.*$/, 'index.html');
    main.innerHTML = `<h1 class="adm-h">Commandes</h1>
      <div class="adm-bar"><label class="adm-check"><input type="checkbox" id="adm-showtest"${showTest ? ' checked' : ''}> Afficher les commandes de test</label><span class="cd-note">${data.length} commande(s). Expédier une commande payée envoie automatiquement l’e-mail d’expédition au client.</span></div>
      <div class="adm-list">${data.map((o) => {
        const ps = PS[o.payment_status] || [o.payment_status, ''];
        const a = o.shipping_address || {};
        return `<details class="cd-card adm-order"><summary><b>${esc(o.number)}</b>${o.is_test ? badge('TEST', 'warn') : ''}${badge(ps[0], ps[1])}${badge(ST[o.status] || o.status)}<span>${esc(o.customer_name)}</span><span>${eur(o.total_cents)}</span><time>${dt(o.created_at)}</time></summary>
          <div class="adm-order-b">
            <div><h3>Articles</h3><ul class="cd-lines">${(o.order_items || []).map((i) => `<li><span>${esc(i.name)} × ${i.quantity}</span><b>${eur(i.unit_price_cents * i.quantity)}</b></li>`).join('')}<li class="cd-total"><span>Total TTC${o.promo_code ? ' (code ' + esc(o.promo_code) + ')' : ''}</span><b>${eur(o.total_cents)}</b></li>${o.refunded_cents ? `<li><span>Remboursé</span><b>${eur(o.refunded_cents)}</b></li>` : ''}</ul>
              <p class="cd-note">${esc(o.email)}<br>${esc([a.adresse, a.complement, [a.code_postal, a.ville].filter(Boolean).join(' '), a.pays].filter(Boolean).join(', '))}</p>
              <a class="chip" href="${esc(base)}#/commande/${esc(o.number)}?t=${esc(o.track_token)}" target="_blank" rel="noopener">Page client de la commande</a></div>
            <form class="adm-ship" data-num="${esc(o.number)}"><h3>Expédition</h3>
              <label>Transporteur<input class="field" name="carrier" value="${esc(o.carrier || '')}" placeholder="Colissimo, Chronopost, DPD…" maxlength="60"></label>
              <label>Numéro de suivi<input class="field" name="tracking" value="${esc(o.tracking_number || '')}" maxlength="80"></label>
              <label>Lien de suivi (https)<input class="field" name="url" type="url" value="${esc(o.tracking_url || '')}" placeholder="https://…"></label>
              <div class="cd-actions"><button class="btn" name="ship"${['paid', 'partially_refunded'].includes(o.payment_status) ? '' : ' disabled title="Commande non payée"'}>Enregistrer et marquer expédiée</button><button class="btn ghost" name="save">Enregistrer sans changer le statut</button></div>
              <label>Statut<select class="field" name="status">${Object.entries(ST).map(([k, v]) => `<option value="${k}"${k === o.status ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
              <button class="chip" name="setstatus">Appliquer le statut</button>
            </form></div></details>`;
      }).join('') || '<p class="cd-note">Aucune commande.</p>'}</div>`;
    $('#adm-showtest').onchange = (e) => { showTest = e.target.checked; orders(); };
    $$('.adm-ship', main).forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const which = e.submitter && e.submitter.name, num = f.dataset.num, d = new FormData(f);
      let res;
      if (which === 'setstatus') res = await sb.from('orders').update({ status: d.get('status') }).eq('number', num);
      else res = await sb.rpc('admin_set_tracking', { p_number: num, p_carrier: d.get('carrier'), p_tracking_number: d.get('tracking'), p_tracking_url: d.get('url') || null, p_mark_shipped: which === 'ship' });
      if (res.error) toast(res.error.message === 'lien_suivi_invalide' ? 'Le lien de suivi doit commencer par https://' : res.error.message, true);
      else { toast('Commande ' + num + ' mise à jour.'); orders(); }
    }));
  }

  // ------------------------------------------------------------------ E-mails
  const KIND = { order_paid: 'Confirmation d’achat', payment_pending: 'Paiement en attente', payment_failed: 'Paiement échoué', order_shipped: 'Expédition', order_refunded: 'Remboursement', admin_alert: 'Alerte admin', test: 'Test' };
  async function emails() {
    main.innerHTML = '<h1 class="adm-h">E-mails</h1><p class="cd-note">Chargement…</p>';
    const { data, error } = await sb.from('email_outbox').select('id,kind,to_email,status,attempts,last_error,provider,created_at,sent_at,next_attempt_at').order('created_at', { ascending: false }).limit(150);
    if (error) { main.innerHTML = `<h1 class="adm-h">E-mails</h1><p class="cd-alert cd-alert-ko">${esc(error.message)}</p>`; return; }
    const tone = { sent: 'ok', pending: 'warn', sending: 'warn', failed: 'ko', cancelled: '' };
    main.innerHTML = `<h1 class="adm-h">E-mails transactionnels</h1>
      <div class="adm-bar"><button class="btn" data-act="flush">Envoyer maintenant les e-mails en attente</button><button class="btn ghost" data-act="test-mail">Envoyer un e-mail de test</button></div>
      <p class="cd-note">Chaque e-mail n’est envoyé qu’une fois (clé de déduplication). En cas d’échec : nouvelles tentatives après 1 min, 5 min, 30 min, 2 h, 6 h, puis alerte.</p>
      <div class="adm-scroll" role="region" aria-label="Historique des e-mails" tabindex="0"><table class="adm-table"><thead><tr><th>Date</th><th>Type</th><th>Destinataire</th><th>État</th><th>Essais</th><th>Détail</th><th></th></tr></thead><tbody>
      ${data.map((e) => `<tr><td>${dt(e.created_at)}</td><td>${esc(KIND[e.kind] || e.kind)}</td><td>${esc(e.to_email)}</td><td>${badge(e.status, tone[e.status])}</td><td>${e.attempts}</td><td class="adm-err">${esc(e.status === 'sent' ? (e.provider || '') + ' · ' + dt(e.sent_at) : e.last_error || (e.status === 'pending' ? 'prochain essai ' + dt(e.next_attempt_at) : ''))}</td><td>${e.status === 'failed' ? `<button class="chip" data-retry="${e.id}">Relancer</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7">Aucun e-mail pour le moment.</td></tr>'}
      </tbody></table></div>`;
    $$('[data-retry]', main).forEach((b) => b.onclick = async () => { const r = await sb.rpc('admin_email_retry', { p_id: b.dataset.retry }); toast(r.error ? r.error.message : 'E-mail remis en file.', !!r.error); emails(); });
  }

  // ------------------------------------------------------------------ Paiement test
  function testPay() {
    main.innerHTML = `<h1 class="adm-h">Paiement test à 0,50 €</h1>
      <div class="cd-card adm-narrow">
        <p class="cd-test-banner">Mode TEST Stripe uniquement : aucune carte réelle n’est débitée, aucune commande réelle n’est créée.</p>
        <p class="cd-note">Le produit « TEST PAIEMENT STRIPE » (0,50 €) n’existe que sur le serveur : il n’apparaît pas dans le catalogue, ne peut pas être commandé par le public et ne consomme aucun stock. La commande est numérotée TEST-xxxxxx et exclue des statistiques.</p>
        <ol class="cd-note"><li>Clique sur « Lancer un paiement test » : une page Stripe de test s’ouvre.</li><li>Carte de test : <b>4242 4242 4242 4242</b>, date future, CVC quelconque (succès) ; <b>4000 0000 0000 0002</b> (refus).</li><li>Au retour, la page de commande affiche l’état confirmé par le serveur et l’e-mail de test part vers ton adresse.</li></ol>
        <label class="adm-lab">E-mail de réception<input class="field" id="adm-test-mail" type="email" value="${esc(user.email)}"></label>
        <div class="cd-actions"><button class="btn" id="adm-test-go">Lancer un paiement test</button></div>
        <p class="cd-note" id="adm-test-out" role="status"></p>
      </div>`;
    $('#adm-test-go').onclick = async (e) => {
      const b = e.currentTarget, out = $('#adm-test-out');
      b.disabled = true; out.textContent = 'Création de la commande de test…';
      const r = await sb.rpc('place_order', { p_items: [{ slug: 'test-paiement-stripe', qty: 1 }], p_email: $('#adm-test-mail').value.trim(), p_name: 'Test administrateur',
        p_shipping: { adresse: 'Commande de test', code_postal: '00000', ville: 'Test', pays: 'France', cgv_acceptees: { version: 'test' } }, p_promo: null, p_test: true });
      if (r.error) { out.textContent = 'Erreur : ' + r.error.message; b.disabled = false; return; }
      const o = Array.isArray(r.data) ? r.data[0] : r.data;
      out.textContent = `Commande ${o.o_number} créée. Ouverture de Stripe (mode test)…`;
      const f = await sb.functions.invoke('create-checkout', { body: { order_id: o.o_id, token: o.o_token, v: 2, site_url: location.href.replace(/admin\.html.*$/, 'index.html') } });
      if (f.data && f.data.url) { location.assign(f.data.url); return; }
      const code = await fnErr(f);
      out.textContent = code === 'stripe_test_non_configure' ? 'La clé Stripe de TEST n’est pas encore configurée (secret STRIPE_TEST_SECRET_KEY dans Supabase). Voir le tableau de bord.' : 'Paiement test indisponible : ' + code;
      b.disabled = false;
    };
  }

  // ------------------------------------------------------------------ Studio de l'accueil
  const SECTIONS = [['Hero', 'Ouverture (hero)'], ['Garanties', 'Bande de garanties'], ['Univers', 'Univers / catégories'], ['Promos', 'Promotions'], ['Ventes', 'Meilleures ventes'], ['Dernières', 'Presque épuisés'], ['Consoles', 'Consoles'], ['Bundles', 'Packs'], ['Manettes', 'Manettes'], ['Casques', 'Casques'], ['Accessoires', 'Accessoires'], ['Pourquoi', 'Pourquoi nous choisir'], ['Engagements', 'Engagements'], ['Avis', 'Avis clients (réels uniquement)'], ['Guide', 'Guide d’achat'], ['FAQ', 'Questions fréquentes'], ['CTA', 'Dernier appel à l’action'], ['Newsletter', 'Newsletter']];
  const PRESETS = { nuit: 'Nuit graphite', violet: 'Halo violet', glace: 'Violet glacé', promo: 'Accent promotion (rouge discret)' };
  const ANIMS = { fondu: 'Fondu', masque: 'Révélation par masque', profondeur: 'Profondeur légère', aucune: 'Aucune' };
  let studio = null;
  async function studioTab() {
    main.innerHTML = '<h1 class="adm-h">Studio de l’accueil</h1><p class="cd-note">Chargement…</p>';
    const draft = await loadSettings('settings_draft');
    settings = settings || (await loadSettings()) || {};
    studio = JSON.parse(JSON.stringify((draft && draft.studio) || settings.studio || {}));
    if (!Array.isArray(studio.sections) || !studio.sections.length) studio.sections = SECTIONS.map(([key]) => ({ key, hidden: false }));
    for (const [key] of SECTIONS) if (!studio.sections.some((s) => s.key === key)) studio.sections.push({ key, hidden: false });
    studio.scenes = Array.isArray(studio.scenes) ? studio.scenes : [];
    drawStudio();
  }
  function drawStudio() {
    const label = Object.fromEntries(SECTIONS);
    main.innerHTML = `<h1 class="adm-h">Studio de l’accueil</h1>
      <p class="cd-note">Ordre et visibilité des scènes, et scènes média insérées entre deux blocs. Rien n’est publié sans confirmation : enregistre un brouillon, prévisualise, puis publie.</p>
      <div class="adm-grid"><section class="cd-card"><h2>Scènes</h2><ol class="adm-sort">${studio.sections.map((s, i) => `<li data-i="${i}"><span>${esc(label[s.key] || s.key)}</span><span class="adm-sort-a"><button class="chip" data-up="${i}" aria-label="Monter">↑</button><button class="chip" data-down="${i}" aria-label="Descendre">↓</button><label class="adm-check"><input type="checkbox" data-hide="${i}"${s.hidden ? '' : ' checked'}> visible</label></span></li>`).join('')}</ol></section>
      <section class="cd-card"><h2>Scènes média</h2><div id="adm-scenes">${studio.scenes.map(sceneForm).join('') || '<p class="cd-note">Aucune scène média.</p>'}</div><button class="btn ghost" id="adm-add-scene">Ajouter une scène média</button></section></div>
      <div class="adm-bar"><button class="btn ghost" id="adm-draft">Enregistrer le brouillon</button><a class="btn ghost" href="index.html?apercu=studio#/" target="_blank" rel="noopener">Prévisualiser le brouillon</a><button class="btn" id="adm-publish">Publier sur le site</button></div>`;
    $$('[data-up]').forEach((b) => b.onclick = () => { const i = +b.dataset.up; if (i > 0) { [studio.sections[i - 1], studio.sections[i]] = [studio.sections[i], studio.sections[i - 1]]; drawStudio(); } });
    $$('[data-down]').forEach((b) => b.onclick = () => { const i = +b.dataset.down; if (i < studio.sections.length - 1) { [studio.sections[i + 1], studio.sections[i]] = [studio.sections[i], studio.sections[i + 1]]; drawStudio(); } });
    $$('[data-hide]').forEach((c) => c.onchange = () => { studio.sections[+c.dataset.hide].hidden = !c.checked; });
    $('#adm-add-scene').onclick = () => { readScenes(); studio.scenes.push({ id: 's' + Date.now().toString(36), after: 'Promos', title: '', text: '', cta: '', link: '#/boutique', image: '', image_mobile: '', video: '', focal: '50% 50%', height: '70', overlay: 35, preset: 'violet', anim: 'fondu' }); drawStudio(); };
    $$('[data-del-scene]').forEach((b) => b.onclick = () => { readScenes(); studio.scenes = studio.scenes.filter((s) => s.id !== b.dataset.delScene); drawStudio(); });
    $$('input[type=file][data-up-scene]').forEach((inp) => inp.onchange = () => uploadMedia(inp));
    $('#adm-draft').onclick = () => saveStudio(false);
    $('#adm-publish').onclick = () => { if (confirm('Publier ces réglages sur la page d’accueil du site ?')) saveStudio(true); };
  }
  function sceneForm(s) {
    const opt = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('');
    return `<fieldset class="adm-scene" data-id="${esc(s.id)}"><legend>Scène média</legend>
      <label>Placée après<select class="field" name="after">${SECTIONS.map(([k, l]) => `<option value="${k}"${k === s.after ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Titre<input class="field" name="title" maxlength="90" value="${esc(s.title)}"></label>
      <label>Texte<textarea class="field" name="text" maxlength="400" rows="2">${esc(s.text)}</textarea></label>
      <div class="adm-2"><label>Bouton<input class="field" name="cta" maxlength="40" value="${esc(s.cta)}"></label><label>Lien du bouton<input class="field" name="link" maxlength="200" value="${esc(s.link)}" placeholder="#/boutique"></label></div>
      <div class="adm-2"><label>Image ordinateur<input class="field" name="image" value="${esc(s.image)}" placeholder="https://…"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-up-scene="image"></label>
      <label>Image mobile (facultatif)<input class="field" name="image_mobile" value="${esc(s.image_mobile)}" placeholder="https://…"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-up-scene="image_mobile"></label></div>
      <label>Vidéo (MP4/WebM, facultatif, lecture muette en boucle)<input class="field" name="video" value="${esc(s.video)}" placeholder="https://…"><input type="file" accept="video/mp4,video/webm" data-up-scene="video"></label>
      <div class="adm-3"><label>Cadrage (x% y%)<input class="field" name="focal" value="${esc(s.focal)}" pattern="\\d{1,3}% \\d{1,3}%"></label><label>Hauteur (% d’écran)<input class="field" name="height" type="number" min="40" max="100" value="${esc(s.height)}"></label><label>Voile sombre (%)<input class="field" name="overlay" type="number" min="0" max="80" value="${esc(s.overlay)}"></label></div>
      <div class="adm-2"><label>Fond (palette autorisée)<select class="field" name="preset">${opt(PRESETS, s.preset)}</select></label><label>Animation<select class="field" name="anim">${opt(ANIMS, s.anim)}</select></label></div>
      <button type="button" class="chip" data-del-scene="${esc(s.id)}">Retirer cette scène</button></fieldset>`;
  }
  function readScenes() {
    $$('.adm-scene').forEach((fs) => {
      const s = studio.scenes.find((x) => x.id === fs.dataset.id); if (!s) return;
      $$('[name]', fs).forEach((el) => { s[el.name] = el.value.trim(); });
    });
  }
  const MAX = { image: 8 * 1048576, video: 45 * 1048576 };
  async function uploadMedia(inp) {
    const f = inp.files && inp.files[0]; if (!f) return;
    const isVid = inp.dataset.upScene === 'video';
    const okType = isVid ? /^video\/(mp4|webm)$/.test(f.type) : /^image\/(jpeg|png|webp|avif)$/.test(f.type);
    if (!okType) return toast('Format refusé : ' + (isVid ? 'MP4 ou WebM' : 'JPEG, PNG, WebP ou AVIF') + ' uniquement.', true);
    if (f.size > (isVid ? MAX.video : MAX.image)) return toast('Fichier trop lourd (max ' + (isVid ? '45' : '8') + ' Mo).', true);
    if (!isVid) {
      const dim = await new Promise((r) => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.onerror = () => r([0, 0]); i.src = URL.createObjectURL(f); });
      if (dim[0] < 800) return toast('Image trop petite (au moins 800 px de large).', true);
    }
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm' }[f.type];
    const path = `studio/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.${ext}`;
    toast('Envoi du fichier…');
    const { error } = await sb.storage.from('site').upload(path, f, { contentType: f.type, cacheControl: '31536000' });
    if (error) return toast('Envoi refusé : ' + error.message, true);
    const url = sb.storage.from('site').getPublicUrl(path).data.publicUrl;
    const fs = inp.closest('.adm-scene'); fs.querySelector(`[name="${inp.dataset.upScene}"]`).value = url;
    toast('Fichier envoyé.');
  }
  async function saveStudio(publish) {
    readScenes();
    for (const s of studio.scenes) {
      for (const k of ['image', 'image_mobile', 'video']) if (s[k] && !/^https:\/\/[^\s"'<>()]+$/.test(s[k])) return toast('Lien de média invalide (https uniquement).', true);
      if (s.link && !/^(#\/[\w\-/?=&%.]*|https:\/\/[^\s"'<>]+)$/.test(s.link)) return toast('Lien du bouton invalide.', true);
      if (!PRESETS[s.preset]) s.preset = 'violet'; // « bleu » : ancienne clé des scènes déjà enregistrées
      if (!ANIMS[s.anim]) s.anim = 'fondu';
    }
    const draftVal = { studio: { ...studio, saved_at: new Date().toISOString() } };
    let r = await sb.from('site_content').upsert({ key: 'settings_draft', value: draftVal });
    if (r.error) return toast(r.error.message, true);
    if (publish) {
      settings = (await loadSettings()) || {};
      settings.studio = { sections: studio.sections, scenes: studio.scenes, published_at: new Date().toISOString() };
      r = await sb.from('site_content').upsert({ key: 'settings', value: settings });
      if (r.error) return toast(r.error.message, true);
      toast('Accueil publié.');
    } else toast('Brouillon enregistré.');
  }

  // ------------------------------------------------------------------ Avis
  async function reviews() {
    main.innerHTML = '<h1 class="adm-h">Avis clients</h1><p class="cd-note">Chargement…</p>';
    const OLD = 'id,site_id,rating,title,body,author_name,verified,status,created_at';
    const lire = (cols) => sb.from('reviews').select(cols).order('created_at', { ascending: false }).limit(200);
    let hasScope = true;
    let res = await lire(OLD + ',scope,is_manual');
    if (res.error) { hasScope = false; res = await lire(OLD); } // base pas encore mise à jour : l'ancienne page continue de marcher
    const { data, error } = res;
    if (error) { main.innerHTML = `<h1 class="adm-h">Avis clients</h1><p class="cd-alert cd-alert-ko">${esc(error.message)}</p>`; return; }
    const content = await loadSettings('content').catch(() => null);
    const prods = ((content && content.products) || []).filter((p) => p && p.id).slice().sort((x, y) => String(x.name || x.id).localeCompare(String(y.name || y.id), 'fr'));
    const SC = { product: 'ce produit', others: 'tous les autres produits', both: 'ce produit + tous les autres' };
    const addForm = !hasScope
      ? '<p class="cd-note">Pour pouvoir ajouter des avis toi-même, exécute d’abord le fichier <b>supabase/migrations/20261215120000_avis_manuels.sql</b> dans Supabase → SQL Editor, puis recharge cette page.</p>'
      : `<details class="cd-card"><summary><b>Ajouter un avis client</b></summary>
        <form id="adm-rv-add" class="adm-ship" style="margin-top:.8rem">
          <label>Produit concerné${prods.length
            ? `<select class="field" name="site" required>${prods.map((p) => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join('')}</select>`
            : '<input class="field" name="site" required maxlength="80" placeholder="identifiant du produit (ex. dualsense)">'}</label>
          <fieldset style="border:0;margin:0;padding:0;display:grid;gap:.4rem"><legend style="padding:0;margin-bottom:.3rem;font-weight:700;font-size:.84rem;color:var(--cd-text-2)">Où afficher cet avis ?</legend>
            <label class="adm-check"><input type="radio" name="scope" value="product" checked> Sur ce produit uniquement</label>
            <label class="adm-check"><input type="radio" name="scope" value="others"> Sur tous les autres produits (pas sur celui-ci)</label>
            <label class="adm-check"><input type="radio" name="scope" value="both"> Sur ce produit et sur tous les autres</label>
          </fieldset>
          <div class="adm-2"><label>Nom affiché<input class="field" name="author" required maxlength="60" placeholder="Prénom et initiale (ex. Julien M.)"></label>
          <label>Note<select class="field" name="rating">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${'★'.repeat(n)}${'☆'.repeat(5 - n)} (${n}/5)</option>`).join('')}</select></label></div>
          <label>Titre (facultatif)<input class="field" name="title" maxlength="120"></label>
          <label>Avis<textarea class="field" name="body" required maxlength="2000" rows="4"></textarea></label>
          <label>Date de l’avis (facultatif, aujourd’hui par défaut)<input class="field" name="date" type="date" max="${new Date().toISOString().slice(0, 10)}"></label>
          <div class="cd-actions"><button class="btn" type="submit">Publier cet avis</button></div>
        </form></details>`;
    main.innerHTML = `<h1 class="adm-h">Avis clients</h1><p class="cd-note">Les avis des clients qui ont payé une commande contenant le produit arrivent ici en attente : rien n’est affiché sur le site avant ta validation. Tu peux aussi ajouter toi-même un avis reçu par un autre canal (il est publié tout de suite, sans mention « achat vérifié »).</p>
      ${addForm}
      <div class="adm-list">${data.map((r) => `<article class="cd-card"><p>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)} · <b>${esc(r.author_name)}</b> · ${esc(r.site_id)} · ${dt(r.created_at)} ${badge(r.status, r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'ko' : 'warn')}${r.is_manual ? ' ' + badge('Ajouté à la main : ' + (SC[r.scope] || SC.product), '') : ''}</p>${r.title ? `<h3>${esc(r.title)}</h3>` : ''}<p>${esc(r.body)}</p>
      <div class="cd-actions"><button class="btn" data-mod="${r.id}" data-ok="1">Publier</button><button class="btn ghost" data-mod="${r.id}" data-ok="0">Refuser</button></div></article>`).join('') || '<p class="cd-note">Aucun avis reçu pour le moment.</p>'}</div>`;
    $$('[data-mod]').forEach((b) => b.onclick = async () => { const r = await sb.rpc('admin_review_moderate', { p_id: b.dataset.mod, p_approve: b.dataset.ok === '1' }); toast(r.error ? r.error.message : 'Avis mis à jour.', !!r.error); reviews(); });
    const f = $('#adm-rv-add');
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const d = new FormData(f), btn = f.querySelector('button[type=submit]');
      btn.disabled = true;
      const r = await sb.rpc('admin_review_create', {
        p_site_id: String(d.get('site') || '').trim(), p_scope: d.get('scope'), p_rating: Number(d.get('rating')),
        p_title: String(d.get('title') || '').trim() || null, p_body: String(d.get('body') || '').trim(),
        p_author: String(d.get('author') || '').trim(), p_date: d.get('date') ? new Date(d.get('date') + 'T12:00:00').toISOString() : null,
      });
      btn.disabled = false;
      toast(r.error ? r.error.message : 'Avis publié.', !!r.error);
      if (!r.error) reviews();
    };
  }

  // ------------------------------------------------------------------ Messages
  const WD_LBL = { recue: ['reçue — à traiter', 'warn'], en_cours: ['retour en cours', 'info'], remboursee: ['remboursée', 'ok'], refusee: ['refusée', 'ko'] };
  async function messages() {
    main.innerHTML = '<h1 class="adm-h">Messages</h1><p class="cd-note">Chargement…</p>';
    const [{ data, error }, wd] = await Promise.all([
      sb.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('withdrawals').select('*').order('created_at', { ascending: false }).limit(200),
    ]);
    if (error) { main.innerHTML = `<h1 class="adm-h">Messages</h1><p class="cd-alert cd-alert-ko">${esc(error.message)}</p>`; return; }
    const wds = wd.error ? null : (wd.data || []);
    const wdHtml = wds === null ? '<p class="cd-note">Rétractations : disponibles après l’étape 8 de la base.</p>' : `<h2 class="adm-h2">Rétractations en ligne</h2><p class="cd-note">Le client a reçu un accusé de réception par e-mail. Envoie-lui l’adresse de retour, puis rembourse dans Stripe au plus tard 14 jours après sa demande (ou dès la récupération des produits / preuve d’expédition).</p><div class="adm-list">${wds.map((w) => `<article class="cd-card"><p><b>${esc(w.order_number)}</b> · ${esc(w.customer_name)} · <a href="mailto:${esc(w.ack_email)}">${esc(w.ack_email)}</a> · ${dt(w.created_at)} ${badge(...(WD_LBL[w.status] || [w.status, 'info']))}</p><p class="adm-msg">${w.scope === 'partiel' ? 'Une partie de la commande : ' + esc(w.details || '') : 'Toute la commande'}</p><label class="adm-inline">État <select class="field" data-wd="${w.id}">${Object.entries(WD_LBL).map(([k, [l]]) => `<option value="${k}"${k === w.status ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label></article>`).join('') || '<p class="cd-note">Aucune rétractation.</p>'}</div>`;
    main.innerHTML = `<h1 class="adm-h">Messages et rétractations</h1>${wdHtml}<h2 class="adm-h2">Formulaire de contact</h2><div class="adm-list">${data.map((m) => `<article class="cd-card"><p><b>${esc(m.name)}</b> · <a href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.order_number ? ' · commande ' + esc(m.order_number) : ''} · ${dt(m.created_at)} ${badge(m.handled ? 'traité' : 'à traiter', m.handled ? 'ok' : 'warn')}</p><p class="adm-msg">${esc(m.message)}</p>${m.handled ? '' : `<button class="chip" data-handled="${m.id}">Marquer comme traité</button>`}</article>`).join('') || '<p class="cd-note">Aucun message.</p>'}</div>`;
    $$('[data-handled]').forEach((b) => b.onclick = async () => { const r = await sb.from('contact_messages').update({ handled: true }).eq('id', b.dataset.handled); toast(r.error ? r.error.message : 'Message marqué comme traité.', !!r.error); messages(); });
    $$('[data-wd]').forEach((sel) => sel.onchange = async () => { const r = await sb.from('withdrawals').update({ status: sel.value, handled_at: sel.value === 'recue' ? null : new Date().toISOString() }).eq('id', sel.dataset.wd); toast(r.error ? r.error.message : 'Rétractation mise à jour.', !!r.error); messages(); });
  }

  // ------------------------------------------------------------------ Réglages
  const PAY = [['card', 'Carte bancaire (CB, Visa, Mastercard) + Apple Pay', true], ['klarna', 'Klarna'], ['paypal', 'PayPal (à activer d’abord dans Stripe)'], ['link', 'Link (Stripe)'], ['bancontact', 'Bancontact'], ['ideal', 'iDEAL'], ['eps', 'EPS']];
  async function settingsTab() {
    settings = (await loadSettings()) || {};
    const co = settings.company || {};
    const f = (k, l, hint = '', type = 'text') => `<label>${l}<input class="field" name="${k}" type="${type}" value="${esc(co[k] || '')}">${hint ? `<small class="cd-note">${hint}</small>` : ''}</label>`;
    main.innerHTML = `<h1 class="adm-h">Réglages</h1><form id="adm-set" class="adm-grid">
      <section class="cd-card"><h2>Site</h2><label>Adresse publique du site (URL canonique)<input class="field" name="site_url" type="url" required value="${esc(settings.site_url || '')}"><small class="cd-note">À remplacer par ton nom de domaine le jour du raccordement (ex. https://www.consoldepot.fr/). Sert aux liens des e-mails et au référencement.</small></label></section>
      <section class="cd-card"><h2>Moyens de paiement affichés</h2><p class="cd-note">Coche uniquement les moyens activés dans ton tableau de bord Stripe. Stripe masque automatiquement ceux qui ne sont pas éligibles pour une commande.</p>${PAY.map(([k, l, lock]) => `<label class="adm-check"><input type="checkbox" name="pm" value="${k}"${(settings.payment_methods || ['card']).includes(k) || lock ? ' checked' : ''}${lock ? ' disabled' : ''}> ${l}</label>`).join('')}</section>
      <section class="cd-card"><h2>Identité légale (mentions, pied de page, e-mails)</h2>
        <p class="cd-alert ${co.verified ? 'cd-alert-ok' : 'cd-alert-ko'}">${co.verified ? 'Informations confirmées par le propriétaire.' : 'À vérifier : le SIRET actuellement publié ne passe pas le contrôle de clé (numéro probablement fictif). Renseigne les informations réelles de ton entreprise.'}</p>
        ${f('name', 'Raison sociale')}${f('legal_form', 'Forme juridique (SAS, SARL, EI…)')}${f('capital', 'Capital social')}${f('siret', 'SIRET (14 chiffres)')}${f('vat', 'N° TVA intracommunautaire', 'Ou « non assujetti » si franchise en base de TVA.')}
        ${f('address', 'Adresse du siège')}${f('email', 'E-mail de contact', '', 'email')}${f('phone', 'Téléphone')}${f('email_admin', 'E-mail des alertes administrateur', 'Facultatif : sinon l’e-mail de ton compte administrateur.', 'email')}
        ${f('mediator', 'Médiateur de la consommation (nom, adresse, site)')}${f('host', 'Hébergeur du site (nom, adresse, téléphone)')}
        <label class="adm-check"><input type="checkbox" name="verified"${co.verified ? ' checked' : ''}> Je confirme que ces informations sont exactes</label></section>
      <div class="adm-bar"><button class="btn">Enregistrer les réglages</button></div></form>`;
    $('#adm-set').onsubmit = async (e) => {
      e.preventDefault();
      const fm = e.currentTarget, d = new FormData(fm);
      const siret = String(d.get('siret') || '').replace(/\s/g, '');
      if (siret && (!/^\d{14}$/.test(siret) || !luhn(siret) || !luhn(siret.slice(0, 9)))) return toast('SIRET invalide (14 chiffres, clé de contrôle).', true);
      const url = String(d.get('site_url') || '').trim();
      if (!/^https:\/\/[^\s"'<>]+\/$/.test(url)) return toast('URL du site invalide : https://… terminée par /', true);
      settings.site_url = url;
      settings.payment_methods = ['card', ...d.getAll('pm').filter((x) => x !== 'card')];
      settings.company = Object.assign({}, co, ...['name', 'legal_form', 'capital', 'siret', 'vat', 'address', 'email', 'phone', 'email_admin', 'mediator', 'host'].map((k) => ({ [k]: String(d.get(k) || '').trim() })), { verified: d.get('verified') === 'on' });
      const r = await sb.from('site_content').upsert({ key: 'settings', value: settings });
      toast(r.error ? r.error.message : 'Réglages enregistrés.', !!r.error);
    };
  }
  const luhn = (n) => { let s = 0; [...n].reverse().forEach((c, i) => { let d = +c; if (i % 2) { d *= 2; if (d > 9) d -= 9; } s += d; }); return s % 10 === 0; };

  // ------------------------------------------------------------------ Navigation
  const TABS = { dash, orders, emails, test: testPay, studio: studioTab, reviews, messages, settings: settingsTab };
  async function show(tab) {
    $$('.adm-tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    try { await TABS[tab](); } catch (e) { main.innerHTML = `<p class="cd-alert cd-alert-ko">Erreur : ${esc(e.message)}</p>`; }
    main.focus({ preventScroll: true });
  }
  D.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-act]');
    if (!t) return;
    if (t.dataset.tab) { history.replaceState(null, '', '#' + t.dataset.tab); return show(t.dataset.tab); }
    const act = t.dataset.act;
    t.disabled = true;
    if (act === 'test-mail') { const r = await sb.functions.invoke('admin-tools', { body: { action: 'send_test_email', to: user.email } }); toast(r.data ? 'E-mail de test mis en file pour ' + user.email + '.' : 'Échec : ' + await fnErr(r), !r.data); }
    if (act === 'flush') { const r = await sb.functions.invoke('admin-tools', { body: { action: 'flush_emails' } }); toast(r.data ? 'Envoi lancé : ' + JSON.stringify(r.data.envoi) : 'Échec : ' + await fnErr(r), !r.data); emails(); }
    if (act === 'setup-test') { const r = await sb.functions.invoke('admin-tools', { body: { action: 'setup_test_webhook' } }); toast(r.data && r.data.ok ? 'Webhook de test créé.' : 'Échec : ' + await fnErr(r), !(r.data && r.data.ok)); dash(); }
    t.disabled = false;
  });
  $('#adm-logout').onclick = async () => { await sb.auth.signOut(); location.href = 'admin-connexion.html?next=admin.html'; };
  guard().then((ok) => { if (ok) show((location.hash.slice(1) in TABS) ? location.hash.slice(1) : 'dash'); });
})();
