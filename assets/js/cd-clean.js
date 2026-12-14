/* CONSOL DÉPÔT — refonte 2026-12. Chargé juste après cloud.js, avant le code historique.
   Retire du contenu reçu de Supabase les textes de démonstration (« paiement simulé », avis fictifs, FAQ de démo)
   AVANT le premier affichage : pas de second rendu de la page, pas de texte de démonstration visible même un instant.
   Sans effet une fois l'étape 7 de la base appliquée (contenu déjà propre). */
(function () {
  'use strict';
  const DEMO_TEXT = {
    'Panier paiement': [/simul/i, 'Paiement sécurisé par Stripe. Nous ne voyons ni ne conservons tes données bancaires.'],
    'Panier confirmation': [/simul/i, 'Commande enregistrée'],
    'Avis mention': [/d[ée]monstration|fictif/i, ''],
    'Avis liste': [/fictif/i, ''],
    'FAQ liste': [/d[ée]monstration/i, ''],
  };
  const FAKE_REVIEWS = ['Lucas M.', 'Inès R.', 'Karim B.'];
  function clean(C) {
    if (!C || typeof C !== 'object' || !C.texts) return C;
    for (const [k, [re, val]] of Object.entries(DEMO_TEXT)) if (typeof C.texts[k] === 'string' && re.test(C.texts[k])) C.texts[k] = val;
    const r = C.texts['Réassurance liste'];
    if (typeof r === 'string' && /simul/i.test(r)) C.texts['Réassurance liste'] = r.split('\n').filter((l) => !/simul/i.test(l)).concat(['Paiement sécurisé par Stripe']).join('\n');
    if (C.lists && Array.isArray(C.lists.Avis)) C.lists.Avis = C.lists.Avis.filter((a) => !(Array.isArray(a) && FAKE_REVIEWS.includes(String(a[0]).trim())));
    if (C.lists && Array.isArray(C.lists.FAQ)) C.lists.FAQ = C.lists.FAQ.filter((q) => !(Array.isArray(q) && /d[ée]monstration|vraie boutique \?/i.test((q[0] || '') + (q[1] || ''))));
    return C;
  }
  window.CDX_CLEAN = clean;
  try {
    const CL = window.CLOUD;
    if (CL && typeof CL.content === 'function' && !CL.content.__cd) {
      const orig = CL.content;
      const w = function () { return Promise.resolve(orig.apply(this, arguments)).then((v) => { try { clean(v); } catch (_) { /* */ } return v; }); };
      w.__cd = true; CL.content = w;
    }
  } catch (_) { /* */ }
})();
