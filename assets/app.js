const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],K='cd_demo_cart';
const get=()=>{try{return JSON.parse(localStorage.getItem(K))||{}}catch{return{}}},set=c=>{try{localStorage.setItem(K,JSON.stringify(c))}catch{}};
const paint=()=>$$('[data-count]').forEach(n=>n.textContent=Object.values(get()).reduce((a,b)=>a+b,0));paint();
document.addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b||b.disabled)return;const c=get(),q=Math.max(1,+($('#qty')?.value)||1);c[b.dataset.add]=(c[b.dataset.add]||0)+q;set(c);paint();b.textContent='Ajouté';setTimeout(()=>b.textContent='Ajouter au panier',1400)});
const g=$('#grid');
if(g){const q=$('#q'),s=$('#sort'),n=$('#none'),f=()=>{const v=q.value.trim().toLowerCase();let k=0;$$('.card',g).forEach(c=>{c.hidden=!c.dataset.n.includes(v);k+=!c.hidden});n.hidden=k>0},
o=()=>[...g.children].sort((a,b)=>s.value==='p'?a.dataset.p-b.dataset.p:s.value==='d'?b.dataset.p-a.dataset.p:a.dataset.i-b.dataset.i).forEach(c=>g.append(c));
q.value=new URLSearchParams(location.search).get('q')||'';q.form.addEventListener('submit',e=>{e.preventDefault();f()});q.addEventListener('input',f);s.addEventListener('change',o);f()}
// Apparition au défilement : tout est visible par défaut ; on ne masque que ce qui est sous l'écran,
// puis on le révèle dès qu'il approche (même après un défilement très rapide). Sans IntersectionObserver.
{const els=$$('.rv'),vh=()=>innerHeight||document.documentElement.clientHeight;let t=0;
const run=()=>{t=0;els.forEach(x=>{if(x.classList.contains('pre')&&x.getBoundingClientRect().top<vh()+80)x.classList.remove('pre')})};
const ask=()=>{if(!t)t=requestAnimationFrame(run)};
if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
els.forEach(x=>{if(x.getBoundingClientRect().top>vh())x.classList.add('pre')});
addEventListener('scroll',ask,{passive:true});addEventListener('resize',ask);addEventListener('pageshow',run);addEventListener('load',run)}}
