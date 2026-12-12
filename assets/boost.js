/* boost.js : surcouche (animations, réassurance, SEO dynamique). Aucune dépendance. */
(()=>{'use strict';
const PAY_LIVE=false; // passe à true quand Stripe est branché : le texte devient « Paiement sécurisé »
const D=document,H=D.documentElement,RM=matchMedia('(prefers-reduced-motion:reduce)').matches,OK=!RM&&'IntersectionObserver'in window;
const $=s=>D.querySelector(s),main=()=>D.getElementById('main'),route=()=>(location.hash.slice(1)||'/').split('?')[0];
const NAME='CONSOL DÉPÔT',T0=D.title,M0=($('meta[name=description]')||{}).content||'',R0=($('meta[name=robots]')||{}).content||'index,follow',NOIDX=/^\/(panier|compte|suivi|admin)/;
if(OK)H.classList.add('bx-on');
const bar=D.createElement('div');bar.id='bx-p';bar.setAttribute('aria-hidden','true');D.body.appendChild(bar);
let tk=0;addEventListener('scroll',()=>{if(tk)return;tk=requestAnimationFrame(()=>{tk=0;const d=H.scrollHeight-innerHeight;bar.style.transform='scaleX('+(d>0?Math.min(1,scrollY/d):0)+')'})},{passive:true});
const I=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
const PM=[['cb','Carte bancaire CB'],['paypal','PayPal'],['applepay','Apple Pay']];
const logos=()=>'<ul class="bx-pay-l">'+PM.map(a=>'<li><img src="assets/pay/'+a[0]+'.svg" alt="'+a[1]+'" width="72" height="40" loading="lazy" decoding="async"></li>').join('')+'</ul>';
const payBox=ft=>'<div class="bx-pay'+(ft?' ft':'')+'" role="group" aria-label="Moyens de paiement"><p class="bx-pay-t">'+(PAY_LIVE?I('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>'):I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'))+'<span>'+(PAY_LIVE?(ft?'Paiement sécurisé : CB, PayPal et Apple Pay.':'Paiement sécurisé : carte bancaire (CB), PayPal ou Apple Pay.'):(ft?'Bientôt : paiement par CB, PayPal et Apple Pay.':'Bientôt disponible : paiement par carte bancaire (CB), PayPal ou Apple Pay.'))+'</span></p>'+logos()+(PAY_LIVE&&!ft?'<small>Apple Pay est disponible sur les appareils compatibles.</small>':'')+'</div>';
const G=[['main h2',''],['.pinfo>*:not(.buybar)',''],['.gal','z'],['.crow','l'],['.csum,.cartb,.cstep,.cperk',''],['.pgrid>*,.grid>*,.cgrid>*,.deals>*,.tiles>*,.perks>*,.feat>*,.rev>*,.faqs>*,.steps>*,.bx-pay-l li',''],['main .card','']];
let io,w;
const NB=' ',UN='h|min|sec|jours?|ans?|mois|Mo|Go|To|Hz|fps|W|po|cm|mm|kg|g|€|%',
UNRE=new RegExp('(\\d) (?=(?:'+UN+')(?![\\wÀ-ÿ]))','g'),
fix=t=>t.replace(/(\S) ([:;!?»%€])/g,'$1'+NB+'$2').replace(/(«) /g,'$1'+NB).replace(UNRE,'$1'+NB);
function typo(r){if(!r)return;const w=D.createTreeWalker(r,NodeFilter.SHOW_TEXT,{acceptNode:n=>{const p=n.parentNode;return!p||/^(SCRIPT|STYLE|TEXTAREA|OPTION|CODE|PRE)$/.test(p.nodeName)||!/ /.test(n.nodeValue)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}}),L=[];while(w.nextNode())L.push(w.currentNode);L.forEach(n=>{const v=fix(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v})}
function words(m){if(!OK)return;m.querySelectorAll('.hero h1,.hero h2,main h1').forEach(el=>{if(el.dataset.bxs||el.children.length)return;el.dataset.bxs=1;const t=el.textContent.trim().split(/ +/);el.setAttribute('aria-label',t.join(' '));el.textContent='';t.forEach((x,i)=>{const a=D.createElement('span'),b=D.createElement('span');a.className='bxw';a.setAttribute('aria-hidden','true');b.style.setProperty('--wi',i);b.textContent=x;a.appendChild(b);el.append(a,i<t.length-1?' ':'')})})}
function pay(m){const p=route();
if(p.startsWith('/produit/')){const pi=m.querySelector('.pinfo');if(pi&&!pi.querySelector('.bx-pay')){const b=pi.querySelector('[data-a=add]');if(b){const n=b.nextElementSibling;(n&&!n.matches('details')?n:b).insertAdjacentHTML('afterend',payBox())}}}
else if(p==='/panier'){const x=[...m.querySelectorAll('.cbox')].find(e=>{const h=e.querySelector('h3');return h&&/^Paiement$/i.test(h.textContent.trim())}),c=m.querySelector('.csum'),h=x||c;if(h&&!h.querySelector('.bx-pay'))h.insertAdjacentHTML('beforeend',payBox())}
const f=D.getElementById('ft');if(f&&!p.startsWith('/admin')&&!f.querySelector('.bx-pay')){const z=f.querySelector('.fz');z?z.insertAdjacentHTML('beforebegin',payBox(1)):f.insertAdjacentHTML('afterbegin',payBox(1))}}
function reveal(m){if(!OK||route().startsWith('/admin'))return;
io=io||new IntersectionObserver(es=>es.forEach(x=>{if(!x.isIntersecting)return;const n=x.target;io.unobserve(n);n.classList.add('bx-in');if(n.classList.contains('bx-u'))n.classList.add('bx-ud');setTimeout(()=>n.classList.remove('bx','bx-in'),1600)}),{rootMargin:'0px 0px -6% 0px',threshold:.05});
const cnt=new Map();G.forEach(g=>m.querySelectorAll(g[0]).forEach(el=>{if(el.dataset.bxs||el.closest('.bx,.rv,.ax')||/fixed|sticky/.test(getComputedStyle(el).position))return;const n=cnt.get(el.parentNode)||0;cnt.set(el.parentNode,n+1);el.classList.add('bx');if(g[1])el.dataset.bx=g[1];el.style.setProperty('--bd',Math.min(n,8));if(el.tagName==='H2'&&getComputedStyle(el,'::after').content==='none'){el.classList.add('bx-u');if(getComputedStyle(el).textAlign==='center')el.dataset.ul='c'};io.observe(el)}))}
function media(m){m.querySelectorAll('img').forEach((im,i)=>{if(i&&!im.loading)im.loading='lazy';if(!im.decoding)im.decoding='async';if(!im.hasAttribute('alt')){const c=im.closest('article,li,.card,div'),h=c&&c.querySelector('h1,h2,h3');im.alt=h?h.textContent.trim().replace(/\s+/g,' '):''}})}
function seo(m){const p=route(),h=m.querySelector('h1,h2'),t=h?(h.getAttribute('aria-label')||h.textContent).trim().replace(/\s+/g,' '):'',d=$('meta[name=description]'),r=$('meta[name=robots]'),e=m.querySelector('.pinfo p,.lead,.sub'),x=e?e.textContent.trim().replace(/\s+/g,' '):'';
D.title=p==='/'||!t?T0:(t.length>58?t.slice(0,57)+'…':t)+' | '+NAME;if(d)d.content=p==='/'||x.length<50?M0:x.slice(0,155);if(r)r.content=NOIDX.test(p)?'noindex,follow':R0;bar.hidden=p.startsWith('/admin')}
function run(){const m=main();if(!m)return;try{typo(m);typo(D.getElementById('ft'));words(m);pay(m);reveal(m);media(m);seo(m)}catch(e){console.warn('boost',e)}}
D.addEventListener('click',e=>{if(RM)return;const b=e.target.closest('.btn,button');if(!b)return;b.classList.remove('bx-tap');void b.offsetWidth;b.classList.add('bx-tap');if(/ajouter/i.test(b.textContent)){const c=$('a[href="#/panier"]');if(c){c.classList.remove('bx-bump');void c.offsetWidth;c.classList.add('bx-bump')}}},true);
const m=main();let w2;if(m){new MutationObserver(()=>{clearTimeout(w);w=setTimeout(run,30)}).observe(m,{childList:true});new MutationObserver(()=>{if(route()==='/panier'){clearTimeout(w2);w2=setTimeout(()=>pay(m),40)}}).observe(m,{childList:true,subtree:true})}run();
})();

/* Logo : retour fiable à l’accueil (même depuis une fiche, la boutique ou le menu ouvert) */
addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('header a.logo');if(!a||e.button||e.ctrlKey||e.metaKey||e.shiftKey)return;
e.preventDefault();e.stopImmediatePropagation();if(location.hash==='#/'||location.hash===''){scrollTo({top:0,behavior:'smooth'});return}location.hash='#/'},true);
/* Liens internes : toujours ouverts dans la page (jamais de rechargement) */
addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href^="#/"]');
if(!a||e.defaultPrevented||e.button||e.ctrlKey||e.metaKey||e.shiftKey)return;
e.preventDefault();location.hash=a.getAttribute('href')});

/* Guide d’achat : le bouton « M’aider à choisir » ouvre l’assistant */
addEventListener('click',e=>{if(!e.target.closest('[data-gdbot]'))return;const f=document.getElementById('cbfab');if(!f)return;f.click();const i=document.querySelector('#cb input');i.value='Aide-moi à choisir';i.form.requestSubmit()});
