(()=>{const K='cd_consent',TTL=182*864e5,$=(q,r=document)=>r.querySelector(q);
const rd=()=>{try{const v=JSON.parse(localStorage.getItem(K));return v&&v.ts&&Date.now()-v.ts<TTL?v:null}catch(_){return null}};
const save=(st,ad)=>{const v={essential:true,stats:!!st,ads:!!ad,ts:Date.now()};try{localStorage.setItem(K,JSON.stringify(v))}catch(_){}window.CD_CONSENT=v;dispatchEvent(new CustomEvent('cd:consent',{detail:v}));hide();re(true)};
window.CD_CONSENT=rd()||{essential:true,stats:false,ads:false};
let box,btn;
const hide=()=>{if(box)box.hidden=true};
const re=on=>{if(!btn){btn=document.createElement('button');btn.id='ckre';btn.type='button';btn.textContent='🍪';btn.setAttribute('aria-label','Gérer mes cookies');btn.title='Gérer mes cookies';btn.onclick=()=>show();document.body.appendChild(btn)}btn.hidden=!on};
function show(){const c=window.CD_CONSENT;if(!box){box=document.createElement('div');box.id='ck';box.setAttribute('role','dialog');box.setAttribute('aria-labelledby','ckt');
box.innerHTML='<div class="ck-box"><h2 id="ckt">🍪 Tes cookies, ton choix</h2><p>CONSOL DÉPÔT utilise le stockage de ton navigateur : les éléments essentiels font marcher ton panier et ton compte. Les autres (mesure d’audience, contenus tiers) ne sont activés qu’avec ton accord, et tu peux changer d’avis à tout moment. <a href="#/info/Confidentialit%C3%A9">En savoir plus</a></p>'
+'<div class="ck-opts" hidden><label><input type="checkbox" checked disabled><span><b>Essentiels</b><small>Panier, compte, sécurité. Toujours actifs.</small></span></label>'
+'<label><input type="checkbox" id="ckst"><span><b>Mesure d’audience</b><small>Statistiques anonymes pour améliorer le site.</small></span></label>'
+'<label><input type="checkbox" id="ckad"><span><b>Contenus tiers et marketing</b><small>Vidéos, réseaux sociaux, offres personnalisées.</small></span></label></div>'
+'<div class="ck-btns"><button class="btn" data-k="no">Tout refuser</button><button class="btn ghost" data-k="cfg">Personnaliser</button><button class="btn" data-k="yes">Tout accepter</button></div></div>';
document.body.appendChild(box);box.addEventListener('click',e=>{const k=e.target.closest('[data-k]')?.dataset.k;if(!k)return;
if(k==='no')save(0,0);else if(k==='yes')save(1,1);else{const o=$('.ck-opts',box);if(o.hidden){o.hidden=false;e.target.textContent='Valider mon choix'}else save($('#ckst',box).checked,$('#ckad',box).checked)}})}
$('#ckst',box).checked=!!c.stats;$('#ckad',box).checked=!!c.ads;box.hidden=false;if(btn)btn.hidden=true;setTimeout(()=>$('[data-k=no]',box)?.focus({preventScroll:true}),50)}
window.openCookies=show;
const init=()=>{if(rd())re(true);else show()};document.readyState==='loading'?addEventListener('DOMContentLoaded',init):init();
/* SEO : rien à faire ici.
   Ce bloc ajoutait à l'exécution un SECOND <link rel="canonical"> (construit sur location.origin,
   donc faux en préproduction) alors que la page en contient déjà un : deux canoniques concurrentes
   font que Google les ignore toutes les deux. Il injectait aussi un second graphe
   Organization / WebSite / OnlineStore qui faisait doublon.
   Canonique et données structurées sont désormais écrites dans le HTML servi, avec l'adresse réelle
   du site, par tools/build-seo.mjs et index.src.html. */
})();