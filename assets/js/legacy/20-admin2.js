/* CONSOL DÉPÔT — Administration : statistiques, paniers abandonnés, logo (refonte 2026-12)
   Trois onglets ajoutés à l'espace d'administration existant :
   - Statistiques : audience réelle du site (vues, pages, produits regardés, appareils, origines)
     croisée avec les ventes. Les données viennent de la table page_views, qui ne contient aucune
     donnée personnelle (ni IP, ni cookie, ni identifiant de visiteur).
   - Paniers : les paniers en cours et abandonnés, avec leur contenu et leur valeur.
   - Logo : remplacer le logo du site sans toucher au code.
   Toutes les lectures passent par des fonctions de base qui vérifient que le compte est bien
   administrateur côté serveur : un visiteur qui bricolerait l'interface n'obtiendrait rien. */

const cdSb = () => (window.CLOUD && CLOUD.sb) || null;
const cdNb = (n) => Number(n || 0).toLocaleString('fr-FR');
const cdPct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

/* ---------- Onglet Statistiques ---------- */
const statsTab = () => {
  setTimeout(cdChargerStats, 0);
  return `<div class="row mb"><label class="chip">Période
    <select class="field" data-cds="jours" style="margin-left:.5rem">
      <option value="7">7 derniers jours</option>
      <option value="30" selected>30 derniers jours</option>
      <option value="90">90 derniers jours</option>
      <option value="365">12 derniers mois</option>
    </select></label><button class="chip" data-cds="rafraichir">Actualiser</button></div>
    <div id="cd-stats"><p class="note">Chargement des statistiques…</p></div>`;
};

async function cdChargerStats() {
  const zone = document.getElementById('cd-stats');
  if (!zone) return;
  const c = cdSb();
  if (!c) { zone.innerHTML = '<p class="card">Statistiques indisponibles : la connexion à la base n’est pas établie.</p>'; return; }
  const sel = document.querySelector('[data-cds="jours"]');
  const jours = sel ? Number(sel.value) || 30 : 30;
  zone.innerHTML = '<p class="note">Chargement des statistiques…</p>';
  const { data, error } = await c.rpc('admin_stats', { p_jours: jours });
  if (error || !data) {
    zone.innerHTML = `<p class="card">Statistiques indisponibles.<br><span class="note">${esc(error ? error.message : 'réponse vide')}</span></p>`;
    return;
  }
  const d = data;
  const vues = Number(d.vues_total || 0);
  const cmd = Number(d.commandes_payees || 0);
  const K = [
    ['👁️', cdNb(vues), 'Pages vues'],
    ['🛒', cdNb(d.commandes || 0), 'Commandes'],
    ['✅', cdNb(cmd), 'Commandes payées'],
    ['💶', eur((d.ca_cents || 0) / 100), 'Chiffre d’affaires'],
    ['📈', cdPct(cmd, vues) + ' %', 'Taux de conversion'],
    ['🧺', cdNb(d.paniers_en_cours || 0), 'Paniers en cours'],
    ['⏳', cdNb(d.paniers_abandonnes || 0), 'Paniers abandonnés'],
    ['💸', eur((d.paniers_valeur_cents || 0) / 100), 'Valeur abandonnée'],
    ['✉️', cdNb(d.inscrits_newsletter || 0), 'Inscrits newsletter'],
    ['👤', cdNb(d.comptes_clients || 0), 'Comptes clients'],
    ['⭐', cdNb(d.avis_a_moderer || 0), 'Avis à modérer'],
  ];
  const serie = d.vues_par_jour || [];
  const maxJ = Math.max(1, ...serie.map((x) => Number(x.n) || 0));
  const courbe = serie.length
    ? `<div class="cd-spark">${serie.map((x) => `<i style="--h:${Math.round((Number(x.n) / maxJ) * 100)}%" title="${esc(x.jour)} : ${cdNb(x.n)} vues"></i>`).join('')}</div>
       <p class="note">${esc(serie[0].jour)} → ${esc(serie[serie.length - 1].jour)} · pic à ${cdNb(maxJ)} vues/jour</p>`
    : '<p class="note">Aucune vue enregistrée sur la période. La mesure démarre dès la mise en ligne de cette version.</p>';
  const liste = (titre, arr, cle, vide) => `<section class="card dc"><h3>${titre}</h3>${
    (arr && arr.length)
      ? arr.map((x) => `<div class="lrow"><span>${esc(String(x[cle] ?? '—'))}</span><b>${cdNb(x.n)}</b></div>`).join('')
      : `<p class="note">${vide}</p>`}</section>`;
  const app = d.appareils || {};
  const totApp = Object.values(app).reduce((t, n) => t + Number(n || 0), 0);
  zone.innerHTML = `<div class="kpi2">${K.map(([e, a, b]) => `<p><i>${e}</i><b>${a}</b><span>${b}</span></p>`).join('')}</div>
    <div class="dgrid">
      <section class="card dc" style="grid-column:1/-1"><h3>Vues par jour</h3>${courbe}</section>
      ${liste('Pages les plus vues', d.pages, 'chemin', 'Pas encore de données.')}
      ${liste('Produits les plus regardés', d.produits, 'produit', 'Pas encore de données.')}
      ${liste('D’où viennent les visiteurs', d.origines, 'origine', 'Pas encore de données.')}
      <section class="card dc"><h3>Appareils</h3>${
        totApp ? Object.entries(app).map(([k, n]) => `<div class="bar2"><span>${esc(k)}</span><u><i style="width:${cdPct(n, totApp)}%"></i></u><b>${cdPct(n, totApp)} %</b></div>`).join('')
               : '<p class="note">Pas encore de données.</p>'}</section>
    </div>
    <p class="note" style="margin-top:1rem">Mesure sans cookie et sans donnée personnelle : seuls la page, le jour, le type d’appareil et le site d’origine sont enregistrés. Aucune adresse IP, aucun identifiant de visiteur.</p>`;
}

/* ---------- Onglet Paniers ---------- */
const cartsTab = () => {
  setTimeout(cdChargerPaniers, 0);
  return `<div class="row mb"><button class="chip" data-cds="paniers">Actualiser</button></div>
    <div id="cd-paniers"><p class="note">Chargement des paniers…</p></div>`;
};

async function cdChargerPaniers() {
  const zone = document.getElementById('cd-paniers');
  if (!zone) return;
  const c = cdSb();
  if (!c) { zone.innerHTML = '<p class="card">Paniers indisponibles : la connexion à la base n’est pas établie.</p>'; return; }
  zone.innerHTML = '<p class="note">Chargement des paniers…</p>';
  const { data, error } = await c.rpc('admin_carts', { p_limite: 60 });
  if (error) { zone.innerHTML = `<p class="card">Paniers indisponibles.<br><span class="note">${esc(error.message)}</span></p>`; return; }
  const l = Array.isArray(data) ? data : [];
  if (!l.length) { zone.innerHTML = '<p class="card">Aucun panier en cours. Les paniers apparaîtront ici dès que des visiteurs ajouteront des articles.'
    + '<br><span class="note">Un panier est considéré comme abandonné au bout de 2 heures sans commande.</span></p>'; return; }
  const duree = (m) => (m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' j');
  zone.innerHTML = `<p class="note mb">${l.length} panier${l.length > 1 ? 's' : ''} · un panier sans commande depuis plus de 2 heures est considéré comme abandonné.</p>`
    + l.map((p) => {
      const abandon = Number(p.depuis_minutes) >= 120;
      const items = Array.isArray(p.items) ? p.items : [];
      return `<section class="card dc"><h3>${abandon ? '⏳ Abandonné' : '🧺 En cours'} · ${eur((p.total_cents || 0) / 100)}
          <span class="note" style="font-weight:400"> — ${p.articles} article${p.articles > 1 ? 's' : ''}, inactif depuis ${duree(Number(p.depuis_minutes) || 0)}</span></h3>
        ${p.email ? `<div class="lrow"><span>Adresse laissée par le client</span><b>${esc(p.email)}</b></div>` : '<p class="note">Aucune adresse : ce visiteur n’a pas renseigné d’e-mail, il n’est pas contactable.</p>'}
        ${p.connecte ? '<p class="note">Client connecté à son compte.</p>' : ''}
        ${items.map((x) => `<div class="lrow"><span>${esc(x.nom || x.id)}</span><span>${x.q} × ${eur((x.prix_cents || 0) / 100)}</span></div>`).join('')}
      </section>`;
    }).join('');
}

/* ---------- Onglet Logo ---------- */
const logoTab = () => {
  const actuel = (C.images && C.images.Logo) || '';
  return `<div class="card"><h3>Logo du site</h3>
    <p class="note">Il s’affiche dans l’en-tête, dans le pied de page et sur les pages de connexion.
      Format conseillé : PNG ou WebP à fond transparent, environ 640 × 213 pixels.</p>
    <div class="cd-logo-vue">${actuel
      ? `<img src="${esc(actuel)}" alt="Logo actuel">`
      : `<img src="${LOGO}" alt="Logo actuel">`}</div>
    <p class="note">${actuel ? 'Logo personnalisé en place.' : 'Logo d’origine (celui livré avec le site).'}</p>
    <div class="row">
      <label class="chip">Choisir une image<input type="file" accept="image/*" hidden data-cds="logo-fichier"></label>
      ${actuel ? '<button class="chip" data-cds="logo-reset">Revenir au logo d’origine</button>' : ''}
    </div>
    <p class="note" id="cd-logo-etat"></p></div>
  <div class="card"><h3>Icône de l’onglet (favicon)</h3>
    <p class="note">L’icône affichée dans l’onglet du navigateur est un fichier du site :
      <code>assets/favicon-32.png</code> et <code>assets/favicon-180.png</code>.
      Pour la changer, remplace ces deux fichiers dans le dépôt : elle ne se modifie pas depuis cette page,
      car les navigateurs la gardent longtemps en mémoire.</p></div>`;
};

/* ---------- Application du logo choisi, partout dans la page ---------- */
function cdAppliquerLogo() {
  const u = (window.C && C.images && C.images.Logo) || '';
  if (!u) return;
  document.querySelectorAll('img[alt="CONSOL DÉPÔT"], .logo img, #ft .fbr .logo img').forEach((i) => {
    if (i.getAttribute('src') !== u) i.setAttribute('src', u);
  });
}

/* ---------- Actions propres à ces trois onglets ---------- */
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (!t || !t.dataset) return;
  if (t.dataset.cds === 'jours') { cdChargerStats(); return; }
  if (t.dataset.cds === 'logo-fichier' && t.files && t.files[0]) {
    const etat = document.getElementById('cd-logo-etat');
    const f = t.files[0];
    if (!/^image\//.test(f.type)) { if (etat) etat.textContent = 'Ce fichier n’est pas une image.'; return; }
    if (f.size > 2 * 1024 * 1024) { if (etat) etat.textContent = 'Image trop lourde : 2 Mo maximum.'; return; }
    if (etat) etat.textContent = 'Envoi en cours…';
    try {
      let url;
      if (window.CLOUD && CLOUD.is && CLOUD.up) url = await CLOUD.up('site', f, 'logo');
      else url = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(f); });
      C.images = C.images || {};
      C.images.Logo = url;
      if (typeof save === 'function') save();
      cdAppliquerLogo();
      if (etat) etat.textContent = 'Logo mis à jour.';
      if (typeof route === 'function') route();
    } catch (err) {
      if (etat) etat.textContent = 'Envoi impossible : ' + (err && err.message ? err.message : 'erreur inconnue');
    }
  }
});

document.addEventListener('click', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const b = t.closest('[data-cds]');
  if (!b) return;
  const a = b.dataset.cds;
  if (a === 'rafraichir') { cdChargerStats(); return; }
  if (a === 'paniers') { cdChargerPaniers(); return; }
  if (a === 'logo-reset') {
    if (C.images) delete C.images.Logo;
    if (typeof save === 'function') save();
    if (typeof route === 'function') route();
  }
});

/* Le logo personnalisé doit survivre à chaque re-rendu de page. */
addEventListener('hashchange', () => setTimeout(cdAppliquerLogo, 60));
addEventListener('load', () => setTimeout(cdAppliquerLogo, 120));

/* ---------- Onglet « Bandes images » ----------
   Les trois photographies intercalées entre les sections de l'accueil. Pour chacune :
   remplacer l'image, régler son cadrage vertical (une photo verticale recadrée en bandeau
   coupe souvent au mauvais endroit) et sa hauteur. Tout est enregistré dans le contenu du
   site, donc partagé avec les visiteurs comme n'importe quel autre texte ou image. */
const CD_BANDES = [
  { n: 1, ou: 'après « Tout l’univers PlayStation »', def: 'assets/img/bande-dualsense.jpg' },
  { n: 2, ou: 'après « Pourquoi nous »',              def: 'assets/img/bande-rayon-manettes.jpg' },
  { n: 3, ou: 'après la FAQ',                          def: 'assets/img/bande-setup.jpg' },
];
const cdBandeSrc = (n) => (C.images && C.images['Bande ' + n]) || CD_BANDES[n - 1].def;
const cdBandeCad = (n) => { const v = parseFloat(T('Bande ' + n + ' cadrage')); return isFinite(v) ? Math.min(100, Math.max(0, v)) : 50; };
const cdBandeHau = (n) => { const v = parseFloat(T('Bande ' + n + ' hauteur')); return isFinite(v) && v > 0 ? Math.min(40, Math.max(5, v)) : 0; };
const cdBandeZoom = (n) => { const v = parseFloat(T('Bande ' + n + ' zoom')); return isFinite(v) && v >= 100 ? Math.min(300, v) : 100; };

const bandesTab = () => `<p class="card">Les trois photos qui coupent les longs passages de texte sur la page d’accueil.
    Choisis l’image, puis fais glisser le cadrage jusqu’à ce que le sujet tombe bien : une photo verticale
    recadrée en bandeau coupe souvent au mauvais endroit.</p>`
  + CD_BANDES.map(({ n, ou, def }) => {
    const src = cdBandeSrc(n), cad = cdBandeCad(n), hau = cdBandeHau(n), zm = cdBandeZoom(n);
    const perso = src !== def;
    return `<section class="card dc" data-cdb="${n}">
      <h3>Bande ${n} <span class="note" style="font-weight:400">— ${esc(ou)}</span></h3>
      <div class="cd-bande-vue"><img src="${esc(src)}" alt="Aperçu de la bande ${n}"
        style="object-position:50% ${cad}%;height:${hau ? hau + 'rem' : '9rem'};transform-origin:50% ${cad}%;transform:${zm > 100 ? 'scale(' + (zm / 100) + ')' : 'none'}"></div>
      <label>Cadrage vertical <b data-cdb-val="${n}">${cad} %</b>
        <input type="range" min="0" max="100" step="1" value="${cad}" data-cds="bande-cadrage" data-n="${n}" class="field"></label>
      <label>Hauteur affichée <b data-cdb-hau="${n}">${hau ? hau + ' rem' : 'automatique'}</b>
        <input type="range" min="0" max="30" step="1" value="${hau}" data-cds="bande-hauteur" data-n="${n}" class="field"></label>
      <label>Zoom <b data-cdb-zoom="${n}">${zm} %</b>
        <input type="range" min="100" max="300" step="5" value="${zm}" data-cds="bande-zoom" data-n="${n}" class="field"></label>
      <p class="note">Hauteur à 0 : le site choisit lui-même selon la taille de l’écran. Zoom à 100 % : image entière.</p>
      <div class="row">
        <label class="chip">Remplacer l’image<input type="file" accept="image/*" hidden data-cds="bande-fichier" data-n="${n}"></label>
        ${perso ? `<button class="chip" data-cds="bande-reset" data-n="${n}">Remettre la photo d’origine</button>` : ''}
      </div>
      <p class="note" data-cdb-etat="${n}">${perso ? 'Photo personnalisée.' : 'Photo livrée avec le site.'}</p>
    </section>`;
  }).join('');

/* Aperçu immédiat pendant qu'on fait glisser les curseurs */
document.addEventListener('input', (e) => {
  const t = e.target;
  if (!t || !t.dataset || !t.dataset.cds) return;
  const n = Number(t.dataset.n);
  const sec = document.querySelector(`[data-cdb="${n}"]`);
  if (!sec) return;
  const img = sec.querySelector('.cd-bande-vue img');
  if (t.dataset.cds === 'bande-cadrage') {
    const v = Number(t.value);
    img.style.objectPosition = '50% ' + v + '%';
    const b = sec.querySelector(`[data-cdb-val="${n}"]`); if (b) b.textContent = v + ' %';
  }
  if (t.dataset.cds === 'bande-hauteur') {
    const v = Number(t.value);
    img.style.height = v ? v + 'rem' : '9rem';
    const b = sec.querySelector(`[data-cdb-hau="${n}"]`); if (b) b.textContent = v ? v + ' rem' : 'automatique';
  }
  if (t.dataset.cds === 'bande-zoom') {
    const v = Number(t.value);
    img.style.transformOrigin = '50% ' + (sec.querySelector('[data-cds="bande-cadrage"]')?.value || 50) + '%';
    img.style.transform = v > 100 ? 'scale(' + (v / 100) + ')' : 'none';
    const b = sec.querySelector(`[data-cdb-zoom="${n}"]`); if (b) b.textContent = v + ' %';
  }
});

/* Enregistrement quand on relâche le curseur, et remplacement de l'image */
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (!t || !t.dataset || !t.dataset.cds) return;
  const n = Number(t.dataset.n);
  if (t.dataset.cds === 'bande-cadrage' || t.dataset.cds === 'bande-hauteur' || t.dataset.cds === 'bande-zoom') {
    const suffixe = { 'bande-cadrage': ' cadrage', 'bande-hauteur': ' hauteur', 'bande-zoom': ' zoom' }[t.dataset.cds];
    const cle = 'Bande ' + n + suffixe;
    C.texts[cle] = String(Number(t.value));
    if (typeof save === 'function') save();
    if (window.cdMajBandes) cdMajBandes();
    return;
  }
  if (t.dataset.cds === 'bande-fichier' && t.files && t.files[0]) {
    const etat = document.querySelector(`[data-cdb-etat="${n}"]`);
    const f = t.files[0];
    if (!/^image\//.test(f.type)) { if (etat) etat.textContent = 'Ce fichier n’est pas une image.'; return; }
    if (f.size > 6 * 1024 * 1024) { if (etat) etat.textContent = 'Image trop lourde : 6 Mo maximum.'; return; }
    if (etat) etat.textContent = 'Envoi en cours…';
    try {
      let url;
      if (window.CLOUD && CLOUD.is && CLOUD.up) url = await CLOUD.up('site', f, 'bandes');
      else url = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(f); });
      C.images = C.images || {};
      C.images['Bande ' + n] = url;
      if (typeof save === 'function') save();
      if (window.cdMajBandes) cdMajBandes();
      if (typeof route === 'function') route();
    } catch (err) {
      if (etat) etat.textContent = 'Envoi impossible : ' + (err && err.message ? err.message : 'erreur inconnue');
    }
  }
});

document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest ? e.target.closest('[data-cds="bande-reset"]') : null;
  if (!b) return;
  const n = Number(b.dataset.n);
  if (C.images) delete C.images['Bande ' + n];
  delete C.texts['Bande ' + n + ' cadrage'];
  delete C.texts['Bande ' + n + ' hauteur'];
  delete C.texts['Bande ' + n + ' zoom'];
  if (typeof save === 'function') save();
  if (window.cdMajBandes) cdMajBandes();
  if (typeof route === 'function') route();
});
