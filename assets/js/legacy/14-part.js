
/* v21 : menu déroulant fiche produit (animation fluide, état conservé, tout déplier) */
(()=>{const RM=()=>matchMedia('(prefers-reduced-motion:reduce)').matches,all=()=>[...document.querySelectorAll('.accs>details.pacc')],live=d=>d.open&&!d.dataset.closing,
sync=()=>{const ds=all(),o=ds.filter(live).map(d=>+d.dataset.i);window.__acc={id:decodeURIComponent((location.hash.split('/')[2]||'').split('?')[0]),o};const b=document.querySelector('[data-accall]');if(b)b.textContent=o.length===ds.length?'Tout replier':'Tout déplier'},
anim=(d,open)=>{const b=d.querySelector('.acb');if(d._a){d._a.cancel();d._a=null;delete d.dataset.closing}
if(!b||RM()){d.open=open;return sync()}
const E='cubic-bezier(.2,.8,.2,1)';
if(open){d.open=true;const h=b.scrollHeight;d._a=b.animate([{height:'0px',opacity:0},{height:h+'px',opacity:1}],{duration:380,easing:E});d._a.onfinish=()=>{d._a=null}}
else{d.dataset.closing=1;const h=b.offsetHeight;d._a=b.animate([{height:h+'px',opacity:1},{height:'0px',opacity:0}],{duration:280,easing:E});d._a.onfinish=()=>{d._a=null;delete d.dataset.closing;d.open=false;sync()}}
sync()};
document.addEventListener('click',e=>{const s=e.target.closest('.accs>details.pacc>summary');if(s){e.preventDefault();const d=s.parentNode,want=!live(d);anim(d,want);if(want&&innerWidth<900)setTimeout(()=>{if(s.getBoundingClientRect().top<70)s.scrollIntoView({behavior:RM()?'auto':'smooth',block:'start'})},80);return}
const a=e.target.closest('[data-accall]');if(a){const ds=all(),every=ds.every(live);ds.forEach(d=>anim(d,!every))}})})();
