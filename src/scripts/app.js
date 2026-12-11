const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],K='cd_demo_cart';
const get=()=>{try{return JSON.parse(localStorage.getItem(K))||{}}catch{return{}}},set=c=>{try{localStorage.setItem(K,JSON.stringify(c))}catch{}};
const paint=()=>$$('[data-count]').forEach(n=>n.textContent=Object.values(get()).reduce((a,b)=>a+b,0));paint();
document.addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b||b.disabled)return;const c=get(),q=Math.max(1,+($('#qty')?.value)||1);c[b.dataset.add]=(c[b.dataset.add]||0)+q;set(c);paint();b.textContent='Ajouté';setTimeout(()=>b.textContent='Ajouter au panier',1400)});
const g=$('#grid');
if(g){const q=$('#q'),s=$('#sort'),n=$('#none'),f=()=>{const v=q.value.trim().toLowerCase();let k=0;$$('.card',g).forEach(c=>{c.hidden=!c.dataset.n.includes(v);k+=!c.hidden});n.hidden=k>0},
o=()=>[...g.children].sort((a,b)=>s.value==='p'?a.dataset.p-b.dataset.p:s.value==='d'?b.dataset.p-a.dataset.p:a.dataset.i-b.dataset.i).forEach(c=>g.append(c));
q.value=new URLSearchParams(location.search).get('q')||'';q.form.addEventListener('submit',e=>{e.preventDefault();f()});q.addEventListener('input',f);s.addEventListener('change',o);f()}
if('IntersectionObserver'in window){const io=new IntersectionObserver(l=>l.forEach(x=>{if(x.isIntersecting){x.target.classList.add('in');io.unobserve(x.target)}}),{rootMargin:'0px 0px -5% 0px'});$$('.rv').forEach(x=>io.observe(x))}else $$('.rv').forEach(x=>x.classList.add('in'));
