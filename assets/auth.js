(() => {
'use strict';
if (!window.supabase) {
  const w = document.getElementById('wait') || document.querySelector('main h1');
  if (w) { w.hidden = false; w.insertAdjacentHTML('afterend', '<p role="alert">Service momentanément injoignable. Vérifie ta connexion, puis <a href="">recharge la page</a>.</p>'); if (w.id) w.hidden = true; }
  throw new Error('Supabase indisponible');
}
const C = window.CD_CONFIG, $ = (s, r = document) => r.querySelector(s), page = document.body.dataset.page;
const abs = p => new URL(p, location.href).href;
const eur = c => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const ST = { confirmed: 'Commande confirmée', preparing: 'En préparation', shipped: 'Expédiée', out_for_delivery: 'En cours de livraison', delivered: 'Livrée', cancelled: 'Annulée' };
const ERR = [
  [/invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
  [/email not confirmed/i, 'Confirme ton adresse e-mail avant de te connecter.'],
  [/rate limit|too many|security purposes/i, 'Trop de tentatives. Patiente quelques minutes avant de réessayer.'],
  [/different from the old|same password/i, 'Le nouveau mot de passe doit être différent de l’ancien.'],
  [/password should|weak|at least/i, 'Mot de passe trop faible : 8 caractères minimum.'],
  [/expired|invalid.*(token|link)|otp/i, 'Ce lien est invalide ou a expiré.'],
  [/network|fetch/i, 'Connexion impossible. Vérifie ta connexion internet.']
];
const fr = e => (ERR.find(([r]) => r.test(e?.message || ''))?.[1]) || 'Une erreur est survenue. Réessaie dans un instant.';
const say = (t, ok = true, el = $('.msg')) => { if (el) { el.textContent = t; el.className = 'msg ' + (t ? (ok ? 'ok' : 'ko') : ''); } };

document.querySelectorAll('[data-brand]').forEach(e => e.textContent = C.SITE_NAME);
document.title = document.title.split('|')[0].trim() + ' | ' + C.SITE_NAME;
document.querySelectorAll('[data-cgv]').forEach(a => a.href = C.CGV_URL);
document.querySelectorAll('[data-priv]').forEach(a => a.href = C.PRIVACY_URL);
document.querySelectorAll('[data-eye]').forEach(b => b.onclick = () => {
  const i = b.previousElementSibling, h = i.type === 'password';
  i.type = h ? 'text' : 'password'; b.textContent = h ? 'Masquer' : 'Afficher';
});

if (/TON-PROJET|TA-CLE/.test(C.SUPABASE_URL + C.SUPABASE_ANON_KEY)) {
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  say('Configuration manquante : renseigne assets/config.js (URL et clé anon Supabase).', false);
  return;
}
const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);

const next = (d = 'mon-compte.html') => {
  const n = new URLSearchParams(location.search).get('next');
  return n && /^[\w\-./?=&#%]+$/.test(n) && !n.startsWith('//') ? n : d;
};
// Un handler qui renvoie une chaîne affiche cette chaîne comme erreur.
const bind = (f, fn) => f.addEventListener('submit', async e => {
  e.preventDefault();
  const b = $('[type=submit]', f), m = $('.msg', f) || $('.msg');
  b.disabled = true; say('', true, m);
  try { const r = await fn(Object.fromEntries(new FormData(f)), m); if (typeof r === 'string') say(r, false, m); }
  catch (x) { say(fr(x), false, m); }
  b.disabled = false;
});
const checkPw = d => d.password !== d.confirm ? 'Les mots de passe ne correspondent pas.'
  : d.password.length < 8 ? 'Le mot de passe doit contenir au moins 8 caractères.' : '';

const P = {
  adminLogin() {
    const f = $('form'), ok = async () => !!(await sb.from('admins').select('user_id').maybeSingle()).data;
    sb.auth.getSession().then(async ({ data }) => { if (data.session && await ok()) location.replace(next('index.html#/admin')); });
    bind(f, async d => {
      const { error } = await sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
      if (error) throw error;
      if (!(await ok())) { await sb.auth.signOut(); return 'Ce compte n’a pas les droits administrateur.'; }
      location.href = next('index.html#/admin');
    });
  },
  login() {
    const f = $('form');
    bind(f, async d => {
      const { error } = await sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
      if (error) { if (/not confirmed/i.test(error.message)) $('#resend').hidden = false; throw error; }
      location.href = next();
    });
    $('#resend').onclick = async () => {
      const { error } = await sb.auth.resend({ type: 'signup', email: f.email.value.trim(), options: { emailRedirectTo: abs('confirmation.html') } });
      say(error ? fr(error) : 'E-mail de confirmation renvoyé.', !error);
    };
    $('#magic').onclick = async () => {
      const email = f.email.value.trim();
      if (!email) return say('Saisis d’abord ton e-mail.', false);
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: abs('confirmation.html') } });
      say(error ? fr(error) : 'Si ce compte existe, un lien de connexion vient d’être envoyé.', !error);
    };
  },
  signup() {
    const f = $('form');
    bind(f, async d => {
      const bad = checkPw(d); if (bad) return bad;
      const { data, error } = await sb.auth.signUp({ email: d.email.trim(), password: d.password,
        options: { data: { full_name: d.name.trim() }, emailRedirectTo: abs('confirmation.html') } });
      if (error) throw error;
      if (data.session) { location.href = 'mon-compte.html'; return; }
      f.hidden = true;
      say('Presque terminé : si cette adresse est disponible, un e-mail de confirmation vient d’être envoyé. Pense à vérifier tes courriers indésirables.');
    });
  },
  forgot() {
    const f = $('form');
    bind(f, async d => {
      const { error } = await sb.auth.resetPasswordForEmail(d.email.trim(), { redirectTo: abs('nouveau-mot-de-passe.html') });
      if (error) throw error;
      f.hidden = true;
      say('Si un compte existe avec cette adresse, un lien de réinitialisation vient d’être envoyé. Il n’est valable que peu de temps.');
    });
  },
  reset() {
    const f = $('form'); let ready = false;
    const open = () => { ready = true; $('#wait').hidden = true; f.hidden = false; };
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') open(); });
    setTimeout(async () => {
      if (ready) return;
      if ((await sb.auth.getSession()).data.session) return open();
      $('#wait').hidden = true; $('#again').hidden = false;
      say('Ce lien est invalide ou a expiré. Demande-en un nouveau.', false);
    }, 3500);
    bind(f, async d => {
      const bad = checkPw(d); if (bad) return bad;
      const { error } = await sb.auth.updateUser({ password: d.password });
      if (error) throw error;
      f.hidden = true; say('Mot de passe mis à jour. Redirection vers ton compte…');
      setTimeout(() => location.href = 'mon-compte.html', 1500);
    });
  },
  confirm() {
    const h = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search);
    let fin = false;
    const done = ok => {
      if (fin) return; fin = true; $('#wait').hidden = true;
      const a = $('#go'); a.hidden = false;
      a.href = ok ? 'mon-compte.html' : 'connexion.html'; a.textContent = ok ? 'Accéder à mon compte' : 'Aller à la connexion';
      say(ok ? 'Adresse e-mail confirmée. Bienvenue !' : 'Ce lien est invalide ou a expiré. Connecte-toi, ou redemande un e-mail de confirmation.', ok);
    };
    if (h.get('error_description') || q.get('error_description')) return done(false);
    sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN') done(true); });
    setTimeout(async () => done(!!(await sb.auth.getSession()).data.session), 3500);
  },
  async account() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.href = 'connexion.html?next=mon-compte.html'; return; }
    const u = session.user, fp = $('#fp'), fe = $('#fe'), fw = $('#fw');
    $('#app').hidden = false; $('#who').textContent = u.email;
    const { data: p } = await sb.from('profiles').select('full_name,phone,marketing_opt_in').eq('id', u.id).maybeSingle();
    if (p) { fp.elements.name.value = p.full_name || ''; fp.elements.phone.value = p.phone || ''; fp.elements.mkt.checked = !!p.marketing_opt_in; }
    const first = ((p && p.full_name) || '').trim().split(/\s+/)[0], hi = $('#hi'), av = $('#mav');
    if (hi) hi.textContent = first ? 'Bonjour ' + first : 'Bonjour';
    if (av) av.textContent = (first || u.email || '?')[0].toUpperCase();

    bind(fp, async (d, m) => {
      const { error } = await sb.from('profiles').upsert({ id: u.id, email: u.email, full_name: d.name.trim(), phone: d.phone.trim() || null, marketing_opt_in: d.mkt === 'on' });
      if (error) throw error; say('Informations enregistrées.', true, m);
    });
    bind(fe, async (d, m) => {
      const { error } = await sb.auth.updateUser({ email: d.email.trim() }, { emailRedirectTo: abs('confirmation.html') });
      if (error) throw error; say('Un e-mail de confirmation a été envoyé. Le changement sera effectif après validation du lien.', true, m); fe.reset();
    });
    bind(fw, async (d, m) => {
      const bad = checkPw(d); if (bad) return bad;
      const { error } = await sb.auth.updateUser({ password: d.password });
      if (error) throw error; say('Mot de passe modifié.', true, m); fw.reset();
    });

    // Mes commandes : statut en direct (temps réel Supabase) + sondage de secours toutes les 20 s
    const ul = $('#orders'), SK = ['confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered'];
    const li = t => { const e = document.createElement('li'); e.textContent = t; return e; };
    const draw = async () => {
      // .eq('user_id') : un compte administrateur ne voit ici que SES commandes (et non toutes celles de la boutique)
      const { data: o, error } = await sb.from('orders').select('number,created_at,status,total_cents').eq('user_id', u.id).order('created_at', { ascending: false }).limit(20);
      const frag = document.createDocumentFragment();
      if (error) frag.append(li('Impossible de charger tes commandes pour le moment.'));
      else if (!o.length) { const e = li('Ta première commande apparaîtra ici, avec son suivi en direct.'), a = document.createElement('a'); e.className = 'mempty'; a.className = 'btn'; a.href = 'index.html#/boutique'; a.textContent = 'Découvrir la boutique'; e.append(a); frag.append(e); }
      else o.forEach(r => {
        const e = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span'), t = document.createElement('span'), k = SK.indexOf(r.status);
        a.textContent = r.number + ' · ' + new Date(r.created_at).toLocaleDateString('fr-FR');
        b.textContent = (ST[r.status] || r.status) + ' · ' + eur(r.total_cents);
        e.dataset.status = r.status; e.append(a, b);
        if (k >= 0) {
          t.className = 'trk'; t.setAttribute('role', 'img'); t.setAttribute('aria-label', 'Étape ' + (k + 1) + ' sur 5 : ' + ST[r.status]);
          for (let i = 0; i < 5; i++) { const d = document.createElement('i'); if (i < k) d.className = 'done'; else if (i === k) d.className = r.status === 'delivered' ? 'done' : 'now'; t.append(d); }
          e.append(t);
        }
        frag.append(e);
      });
      // on remplace la liste seulement si elle a changé (pas de clignotement)
      const sig = [...frag.childNodes].map(n => n.textContent + (n.dataset ? n.dataset.status : '')).join('|');
      if (ul.dataset.sig !== sig) { ul.dataset.sig = sig; const first = ul.dataset.ready; ul.replaceChildren(frag); ul.dataset.ready = 1; if (first) ul.classList.remove('flash'), void ul.offsetWidth, ul.classList.add('flash'); }
    };
    await draw();
    sb.channel('mon-compte-orders-' + u.id).on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: 'user_id=eq.' + u.id }, draw).subscribe();
    setInterval(() => { if (!document.hidden) draw(); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });

    const { data: adm } = await sb.from('admins').select('user_id').maybeSingle();
    if (adm) $('#adm').hidden = false;
    $('#out').onclick = async () => { await sb.auth.signOut(); location.href = 'connexion.html'; };
    $('#del').onclick = async () => {
      if (!confirm('Supprimer définitivement ton compte ? Cette action est irréversible. Tes commandes déjà passées sont conservées sans lien avec ton compte.')) return;
      const { error } = await sb.rpc('delete_my_account');
      if (error) return say(fr(error), false, $('#dm'));
      await sb.auth.signOut(); location.href = 'index.html';
    };
  }
};

if (['login', 'signup', 'forgot'].includes(page))
  sb.auth.getSession().then(({ data }) => { if (data.session) location.replace(next()); });
P[page]?.();

// À appeler au chargement de la page d'administration du site : await CD.requireAdmin()
// (confort d'affichage uniquement : la vraie protection est assurée par les règles RLS du SQL)
window.CD = { sb, async requireAdmin() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.replace('admin-connexion.html?next=' + encodeURIComponent('index.html#/admin')); return false; }
  const { data } = await sb.from('admins').select('user_id').maybeSingle();
  if (!data) { location.replace('index.html'); return false; }
  return true;
} };
})();
