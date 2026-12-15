(()=>{
/* apparition au défilement des cartes du guide d'achat */
const io='IntersectionObserver'in window?new IntersectionObserver(es=>es.forEach(x=>{if(x.isIntersecting){x.target.classList.add('on');io.unobserve(x.target)}}),{threshold:.12,rootMargin:'0px 0px -6% 0px'}):null,
sc=()=>document.querySelectorAll('.gd2 [data-g]:not([data-go])').forEach(n=>{n.dataset.go=1;io?io.observe(n):n.classList.add('on')}),m=document.getElementById('main');
if(m){new MutationObserver(sc).observe(m,{childList:true});sc()}
/* halo lumineux qui suit le doigt / la souris sur les cartes */
document.addEventListener('pointermove',e=>{const t=e.target;if(!t||!t.closest)return;const c=t.closest('.gdc');if(c){const r=c.getBoundingClientRect();c.style.setProperty('--mx',(e.clientX-r.left)+'px');c.style.setProperty('--my',(e.clientY-r.top)+'px')}
const s=t.closest('.xseal2');if(s){const r=s.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;s.style.setProperty('--rx',(-y*24).toFixed(1)+'deg');s.style.setProperty('--ry',(x*24).toFixed(1)+'deg')}},{passive:true});
document.addEventListener('pointerout',e=>{const s=e.target.closest&&e.target.closest('.xseal2');if(s&&!s.contains(e.relatedTarget)){s.style.setProperty('--rx','0deg');s.style.setProperty('--ry','0deg')}},true);
/* un tap / un clic sur le rond : petit tour sur lui-même */
document.addEventListener('click',e=>{const s=e.target.closest&&e.target.closest('.xseal2');if(!s)return;s.classList.remove('xs-hit');void s.offsetWidth;s.classList.add('xs-hit');clearTimeout(s._h);s._h=setTimeout(()=>s.classList.remove('xs-hit'),900)});
})()