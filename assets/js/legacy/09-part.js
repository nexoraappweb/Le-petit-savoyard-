
const ivGet=()=>kv('readonly',s=>s.get('introVid')).then(x=>x?.buf?Object.assign(new Blob([x.buf],{type:x.type}),{name:x.name}):x).catch(()=>null);
const ivTab=()=>{ivGet().then(f=>{const e=$('#ivs');if(e)e.textContent=f?`${f.name} (${(f.size/1048576).toFixed(1)} Mo), enregistrée ✓`:'Aucune vidéo importée';const p=$('#ivp');if(p&&f){p.src=URL.createObjectURL(f);p.hidden=false}});
return`<div class="card"><h3>Vidéo d’intro avant le site</h3><p>Elle est enregistrée telle quelle, sans compression ni recadrage.</p><p id="ivs">…</p><video id="ivp" controls playsinline hidden style="width:100%;max-height:50vh"></video><label>Importer la vidéo (MP4 H.264 conseillé)<input type="file" accept="video/*" data-ivf></label><div class="row"><button class="btn" data-iv="test">Tester l’intro</button><button class="chip" data-iv="del">Retirer la vidéo</button></div></div><div class="card"><label>Pour tous les visiteurs : nom ou lien du fichier<input class="field" data-tk="Intro lien" placeholder="intro.mp4" value="${esc(T('Intro lien')||'')}"></label><p class="note">Une vidéo importée ici reste dans ce navigateur. Mets le fichier à côté de index.html, écris son nom ici, puis exporte content.json et mets-le en ligne aussi.</p></div>`};
async function ivPlay(test){const o=document.createElement('div');o.id='ivx';document.body.append(o);
const f=await ivGet();let src=f&&URL.createObjectURL(f);if(!src&&window.CLOUD)src=((await CLOUD.content())?.texts?.['Intro lien'])||'';
if(!src){let c=await kv('readonly',s=>s.get('content')).catch(()=>0);src=c?.texts?.['Intro lien'];if(!src)src=await fetch('./content.json').then(r=>r.json()).then(j=>j.texts?.['Intro lien']).catch(()=>'')}
if(!src){o.remove();if(test)alert('Aucune vidéo à tester.');return}
o.innerHTML='<video playsinline muted autoplay preload="auto"></video><div><button>🔊 Activer le son</button><button>Passer</button></div>';
const v=o.querySelector('video'),[a,b]=o.querySelectorAll('button'),end=()=>{v.pause();o.style.opacity=0;setTimeout(()=>{o.remove();if(f)URL.revokeObjectURL(src)},600)};
v.muted=true;v.src=src;v.onended=v.onerror=b.onclick=end;a.onclick=()=>{v.muted=!v.muted;a.textContent=v.muted?'🔊 Activer le son':'🔇 Couper le son';v.play()};
v.play().catch(()=>a.textContent='▶ Lancer la vidéo');}
{if(!PV&&!location.hash.startsWith('#/admin'))ivPlay()}
document.addEventListener('change',async e=>{if(!e.target.matches('[data-ivf]'))return;const f=e.target.files[0];if(!f)return;try{$('#ivs').textContent='Enregistrement…';const buf=await f.arrayBuffer();await kv('readwrite',s=>s.put({name:f.name,type:f.type,buf},'introVid'));try{if(window.CLOUD&&await CLOUD.admin()){$('#ivs').textContent='Envoi vers Supabase…';C.texts['Intro lien']=await CLOUD.up('site',f,'intro');save()}}catch(x){alert('Envoi vers Supabase impossible : '+(x.message||x))}navigator.storage?.persist?.();route()}catch(_){alert('Espace insuffisant dans ce navigateur.')}});
document.addEventListener('click',async e=>{const t=e.target.closest('[data-iv]');if(t){if(t.dataset.iv==='test')ivPlay(1);else{await kv('readwrite',s=>s.delete('introVid'));if(C.texts['Intro lien']){C.texts['Intro lien']='';save()}route()}}
const b=e.target.closest('[data-a=add]'),c=document.querySelector('#hd [href="#/panier"]');if(b&&c&&!RM){const p=b.getBoundingClientRect(),q=c.getBoundingClientRect(),d=document.createElement('i');d.className='fly';d.style.cssText=`left:${p.x+p.width/2}px;top:${p.y}px`;document.body.append(d);d.animate([{},{translate:`0 ${(q.y-p.y)*.7-80}px`,offset:.5},{translate:`${q.x-p.x-p.width/2}px ${q.y-p.y}px`,scale:.3}],{duration:750,easing:'ease-in'}).onfinish=()=>d.remove()}},true);
let pdLast;new MutationObserver(()=>{const g=$('#main .pgrid');if(!g){pdLast=0;return}if(pdLast!==location.hash){pdLast=location.hash;g.classList.add('pdx');g.querySelectorAll('.pinfo>*').forEach((n,i)=>n.style.setProperty('--n',i));setTimeout(()=>g.classList.remove('pdx'),1800)}}).observe($('#main'),{childList:true});
addEventListener('pointermove',e=>{const g=e.target.closest?.('#main .gal');document.querySelectorAll('#main .gal').forEach(n=>{if(n!==g)n.style.transform=''});if(g&&!RM){const r=g.getBoundingClientRect();g.style.transform=`perspective(800px) rotateY(${((e.clientX-r.x)/r.width-.5)*10}deg) rotateX(${(.5-(e.clientY-r.y)/r.height)*10}deg)`}});
if(!RM){let y=scrollY,boost=0,t0=0,f=0,dirty=1,KX=[],TR=[];
/* Refonte 2026-12 (performance, INP) : listes d'éléments mises en cache, visibilité suivie par IntersectionObserver
   au lieu d'une mesure à chaque image, et toutes les lectures de mise en page faites avant les écritures. Rendu identique. */
const vis=new WeakMap(),io=new IntersectionObserver(es=>es.forEach(e=>vis.set(e.target,e.isIntersecting)));
const refresh=()=>{dirty=0;io.disconnect();KX=[...document.querySelectorAll('.kx-t')];TR=[...document.querySelectorAll('#main :is(.trk,.dtrk,.rtrack)')];KX.forEach(n=>n.parentNode&&io.observe(n.parentNode));TR.forEach(c=>io.observe(c))};
new MutationObserver(()=>{dirty=1}).observe(document.body,{childList:true,subtree:true});
const loop=t=>{if(dirty)refresh();const dt=Math.min(t-t0,50)/1000;t0=t;f++;
const kx=KX.filter(n=>n.parentNode&&vis.get(n.parentNode)),tr=TR.filter(c=>vis.get(c));
if(!kx.length&&!tr.length){boost*=.92;y=-1;requestAnimationFrame(loop);return}
const sy=scrollY,H=innerHeight;if(y<0)y=sy;
boost+=(Math.min(Math.abs(sy-y)*12,500)-boost)*.08;y=sy;
kx.forEach(n=>{if(!n.w||f%90===0)n.w=n.scrollWidth/4});
let fin=false;const S=tr.length?(fin=sy+H>=document.documentElement.scrollHeight-4,tr.map(c=>({c,top:c.getBoundingClientRect().top,sl:c.scrollLeft,w:c.clientWidth,sw:c.scrollWidth}))):[];
kx.forEach(n=>{const v=+n.dataset.sp;if(!n.w)return;n.x=((n.x||0)+(Math.abs(v)+boost)*dt)%n.w;n.style.transform=`translate3d(${v>0?-n.x:n.x-n.w}px,0,0) skewX(${-Math.sign(v)*boost/50}deg)`});
const W=[];S.forEach(({c,top,sl,w,sw})=>{const p=fin?1:Math.max(0,Math.min(1,(H-top)/(H*.55)));c.p=c.p===undefined?p:c.p+(p-c.p)*Math.min(1,dt*9);if(Math.abs(p-c.p)<.002)c.p=p;
const key=c.p.toFixed(3)+'|'+Math.round(sl)+'|'+w;if(c.k===key)return;c.k=key;
const L=[...c.children];W.push({e:1-(1-c.p)**3,w,slide:sw>w+10,L,M:L.map(n=>n.offsetLeft-sl+n.offsetWidth/2)})});
/* Refonte 2026-12 : les produits d'un rail ne sont plus masqués ni rétrécis selon leur position.
   L'ancienne chorégraphie descendait l'opacité à 0,1 et l'échelle à 0,84 : des cartes paraissaient
   vides ou décalées pendant le défilement. Il reste un léger glissement d'entrée, rien de plus. */
W.forEach(({e,w,slide,L,M})=>L.forEach((n,i)=>{n.style.translate=e>.999?'none':`${(1-e)*18}px`;n.style.scale=e>.999?'none':(.985+.015*e);n.style.opacity=''}));
requestAnimationFrame(loop)};requestAnimationFrame(loop)}
