
const marquee2=()=>{const P=C.products.filter(cutp).sort((a,b)=>cutp(b)-cutp(a)).slice(0,6),S=['△','○','✕','□'],
W=['Consoles PS5','Manettes','Casques','Jeux','Packs'].map((t,i)=>`<span class="kw">${t}</span><i>${S[i%4]}</i>`),
D=P.length?P.map(p=>`<a class="kd" href="#/produit/${p.id}"><u>−${cutp(p)} %</u><b>${esc(p.name)}</b><em>${eur(p.price)}</em></a>`):W,
r=(l,v,c)=>{const h=`<div class="kx-h">${l.join('')}</div>`;return`<div class="kx-r ${c}"><div class="kx-t" data-sp="${v}">${h.repeat(4)}</div></div>`};
return`<section class="kx" aria-label="Catégories et bonnes affaires">${r(W,55,'a')}${r(D,-40,'b')}</section>`};
