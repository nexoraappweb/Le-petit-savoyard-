/* Assistant : réglages, réponses perso, journal et onglet admin */
(()=>{
const t=k=>(C.texts[k]||'').trim(),E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const N=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/* Identifiant de session de l'assistant.
   crypto.randomUUID() n'existe QUE dans un contexte sécurisé (HTTPS ou localhost) : en HTTP simple,
   ou sur un navigateur ancien, l'appel direct levait « crypto.randomUUID is not a function » et
   interrompait tout le script de l'assistant. On retombe donc proprement sur crypto.getRandomValues
   (disponible hors contexte sécurisé), puis sur Math.random en dernier recours. Cet identifiant ne
   sert qu'à relier les messages d'une même conversation : il n'a aucun rôle de sécurité. */
const uid=()=>{const c=typeof crypto!=='undefined'?crypto:null;
if(c&&typeof c.randomUUID==='function'){try{return c.randomUUID()}catch(_){}}
let b;
if(c&&typeof c.getRandomValues==='function'){try{b=c.getRandomValues(new Uint8Array(16))}catch(_){b=null}}
if(!b){b=new Uint8Array(16);for(let i=0;i<16;i++)b[i]=Math.random()*256|0}
b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;
const h=[];for(let i=0;i<16;i++)h.push((b[i]+0x100).toString(16).slice(1));
return h[0]+h[1]+h[2]+h[3]+'-'+h[4]+h[5]+'-'+h[6]+h[7]+'-'+h[8]+h[9]+'-'+h[10]+h[11]+h[12]+h[13]+h[14]+h[15]};
let cid;try{cid=sessionStorage.cbid||(sessionStorage.cbid=uid())}catch(_){cid=uid()}
const mask=s=>s.replace(/\d(?:[ .-]?\d){12,18}/g,'[numéro masqué]').slice(0,2000);
const WORDS='livraison retour garantie remboursement paiement manette casque console promotion commande'.split(' ');
const near=(a,b)=>{if(Math.abs(a.length-b.length)>1)return false;let i=0;while(a[i]&&a[i]===b[i])i++;
return a.slice(i+1)===b.slice(i+1)||a.slice(i+1)===b.slice(i)||a.slice(i)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))};
window.BOT={
 fix:q=>N(q).length?q.split(/\s+/).map(w=>{const n=N(w);return n.length>4&&!WORDS.includes(n.replace(/s$/,''))&&WORDS.find(x=>near(n,x))||w}).join(' '):q,
 custom(q){const n=' '+N(q)+' ';for(const l of t('Bot réponses').split('\n')){const i=l.indexOf('=');if(i<1)continue;
  if(l.slice(0,i).split(',').map(N).some(k=>k&&n.includes(' '+k+' ')))return E(l.slice(i+1).trim())}},
 welcome:()=>t('Bot accueil')&&E(t('Bot accueil')),
 chips:()=>t('Bot suggestions')?t('Bot suggestions').split(',').map(x=>x.trim()).filter(Boolean):null,
 log(q,html){const txt=new DOMParser().parseFromString(html.replace(/<br>/g,'\n'),'text/html').body.textContent;
  window.CLOUD?.sb.from('bot_messages').insert([{conv:cid,role:'client',body:mask(q)},{conv:cid,role:'bot',body:mask(txt)}]).then(()=>{},()=>{})}
};
const vis=()=>{const b=document.getElementById('cbfab');if(b)b.style.display=t('Bot actif')==='non'?'none':''};
addEventListener('hashchange',vis);setTimeout(vis,2500);
async function load(){const box=document.getElementById('bt-list');if(!box)return;
 try{if(!await CLOUD.admin())throw Error('Connexion admin requise.');const db=()=>CLOUD.sb.from('bot_messages');
  await db().delete().lt('created_at',new Date(Date.now()-90*864e5).toISOString());
  const{data,error}=await db().select('*').order('id',{ascending:false}).limit(1000);if(error)throw error;
  const G=new Map;for(const m of data)G.has(m.conv)?G.get(m.conv).unshift(m):G.set(m.conv,[m]);
  box.innerHTML=[...G].map(([id,l])=>`<details class="card"><summary><b>${E(l.find(m=>m.email)?.email||'Visiteur')}</b> · ${E(new Date(l.at(-1).created_at).toLocaleString('fr-FR'))}<br><small>${E(l[0].body.slice(0,80))}</small></summary>${l.map(m=>`<p style="white-space:pre-wrap;margin:.5rem 0;padding:.6rem .8rem;border-radius:12px;background:${m.role==='client'?'#3700d144':'#ffffff12'}"><b>${m.role==='client'?'Client':'Bot'} :</b> ${E(m.body)}</p>`).join('')}<button class="chip" data-bdel="${E(id)}">Supprimer</button></details>`).join('')||'<p>Aucune conversation pour l’instant.</p>';
 }catch(e){box.textContent='Impossible de charger : '+e.message+' (as-tu exécuté supabase-bot.sql ?)'}}
window.botTab=()=>{setTimeout(load);const f=(k,label,rows,ph)=>`<label><b>${label}</b><textarea class="field" rows="${rows}" data-bk="${k}" placeholder="${ph}">${E(t(k))}</textarea></label>`;
 return `<div class="card" style="display:grid;gap:.8rem"><label><input type="checkbox" id="bt-on" ${t('Bot actif')==='non'?'':'checked'}> Assistant activé</label>${f('Bot accueil','Message d’accueil',2,'Vide = message par défaut')}${f('Bot suggestions','Boutons rapides (séparés par des virgules)',2,'Livraison, Code promo')}${f('Bot réponses','Mes réponses (une par ligne)',5,'horaires, ouvert = Nous répondons du lundi au samedi.')}<button class="btn" id="bt-save">Enregistrer</button></div><h3>Conversations (90 jours)</h3><input class="field" id="bt-q" placeholder="Rechercher un e-mail ou un mot"><button class="chip" id="bt-re">Actualiser</button> <button class="chip" id="bt-sr">Questions sans réponse</button><div id="bt-list">Chargement…</div>`};
addEventListener('click',async e=>{const b=e.target.closest('#bt-save,#bt-re,[data-bdel]');if(!b)return;
 if(b.id==='bt-re')return load();
 if(b.id==='bt-save'){document.querySelectorAll('[data-bk]').forEach(x=>C.texts[x.dataset.bk]=x.value);C.texts['Bot actif']=document.getElementById('bt-on').checked?'oui':'non';save();vis();b.textContent='Enregistré ✓';return}
 if(b.dataset.sure){await CLOUD.sb.from('bot_messages').delete().eq('conv',b.dataset.bdel);load()}else{b.dataset.sure=1;b.textContent='Confirmer la suppression'}});
addEventListener('click',e=>{if(e.target.id!=='bt-sr')return;const i=document.getElementById('bt-q');i.value='pas encore la réponse';i.dispatchEvent(new Event('input',{bubbles:true}))});
addEventListener('input',e=>{if(e.target.id==='bt-q')document.querySelectorAll('#bt-list details').forEach(d=>d.hidden=!d.textContent.toLowerCase().includes(e.target.value.toLowerCase()))});
})();

/* Compréhension : cas fréquents, conseil guidé et mémoire de la conversation */
(()=>{
const N=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),A=(h,x)=>`<a href="${h}">${x}</a>`;
const team=()=>A('#/contact','contacte l’équipe'),eur=v=>v.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
const FOLLOW=['Le moins cher','Le plus cher','En stock','Aide-moi à choisir'];
const CATS=[['vr',/\bvr2?\b|psvr|realite virtuelle/,/VR/],['ssd',/\bssd\b|stockage/,/SSD/],['facade',/facade|coque/,/Façades/],['portal',/portal/,/Portal/],['manette',/manette|dualsense/,/Manette/],['casque',/casque|ecouteur|pulse/,/Casque/],['console',/console|\bps ?5\b|playstation/,/^PlayStation 5/]];
const BUD={console:[500,650],manette:[80,150],casque:[120,200]};
let ctx={};
const list=l=>l.map(p=>`• ${A('#/produit/'+encodeURIComponent(p.id),E(p.name))} : <b>${eur(p.price)}</b>${p.stock>0?'':' (rupture)'}`).join('<br>');
const inCat=k=>C.products.filter(p=>CATS.find(c=>c[0]===k)[2].test(p.cat));
const INFO=[[/belgique|suisse|luxembourg|etranger|outre mer|corse/,'la livraison vers cette destination'],[/\b[34] ?(x|fois)\b|plusieurs fois|klarna|alma/,'le paiement en plusieurs fois'],[/repren|reprise|rachat|revendre/,'la reprise d’ancien matériel'],[/magasin|boutique physique|sur place/,'un magasin physique'],[/precommande|\bps ?6\b/,'les précommandes'],[/facture/,'les factures']];
function smart(q){const n=N(q),R=(html,chips)=>({html,chips});
 if(ctx.ask==='type'){const c=CATS.slice(4).find(c=>c[1].test(n));if(c){ctx={ask:'budget',cat:c[0]};return R('Quel budget maximum ?',[...BUD[c[0]].map(v=>`Moins de ${v} €`),'Peu importe'])}}
 if(ctx.ask==='budget'&&/\d|peu importe/.test(n)){const max=+(n.match(/\d+/)||[1e9])[0],k=ctx.cat,l=inCat(k).filter(p=>p.price<=max&&p.stock>0).sort((a,b)=>b.price-a.price).slice(0,3);ctx={cat:k};
  return R(l.length?'Voici ma sélection, en stock et dans ton budget :<br>'+list(l):'Rien en stock à ce prix pour le moment. Essaie un budget plus large.',FOLLOW)}
 if(/^(slt|bjr|cc|wesh)\b/.test(n)&&n.split(' ').length<3)return R('Salut ! 👋 Tu cherches un produit ou une information ?',['Aide-moi à choisir','Livraison','Code promo']);
 if(/^(ca va|comment ca va|comment vas tu)/.test(n))return R('Très bien, merci ! Qu’est-ce que je peux faire pour toi ?',['Aide-moi à choisir','Suivre ma commande']);
 if(/robot|\bia\b|vraie personne/.test(n))return R(`Je suis un assistant automatique. Pour parler à une personne, ${team()}.`);
 const i=INFO.find(x=>x[0].test(n));if(i)return R(`Je n’ai pas d’information confirmée sur ${i[1]}. Pour une réponse sûre, ${team()}.`);
 if(/mot de passe|mdp/.test(n))return R(`🔑 Tu peux le réinitialiser ici : ${A('mot-de-passe-oublie.html','Mot de passe oublié')}.`);
 if(/(creer|ouvrir|faire) .*compte|inscri/.test(n))return R(`Crée ton compte ici : ${A('inscription.html','Inscription')}.`);
 if(/annul|modifier .*commande/.test(n))return R(`Pour annuler ou modifier une commande, ${team()} vite avec ton numéro de commande. Après réception, tu as 14 jours pour te rétracter.`);
 if(/(pas|jamais) (arrive|recu)|colis perdu|retard/.test(n))return R(`Désolé pour l’attente. Vérifie l’état sur ${A('#/suivi','Suivi de commande')}. S’il n’avance pas, ${team()} avec ton numéro de commande.`);
 if(/drift|joystick|stick qui/.test(n))return R(`Un stick qui bouge tout seul peut relever de la garantie de 2 ans. ${A('#/contact','Décris-nous le problème')} avec ton numéro de commande.`);
 if(/xbox|nintendo|switch/.test(n))return R('Ici c’est 100 % PlayStation. Je peux t’aider à trouver une PS5 ?',['Aide-moi à choisir']);
 if(/(frais|prix|cout|combien).*(livraison|port\b)|livraison (gratuite|offerte)/.test(n))return R('Les frais de livraison sont affichés avant la validation de la commande. Livraison avec suivi : 48 à 72 h ouvrables en France, 3 à 5 jours ouvrables en Italie, Espagne, Portugal, Belgique, Luxembourg et Allemagne, 5 à 7 jours ouvrables dans les autres pays de l’UE.',['Voir les offres','Retours et garantie']);
 if(/\bjeux?\b|fifa|\bgta\b|call of/.test(n)&&!C.products.some(p=>p.family==='Jeux'))return R(`Je ne vois pas de jeux vendus à l’unité pour le moment. Regarde les ${A('#/boutique?f=Bundles','packs')}.`);
 const two=['digital','slim','pro','standard'].filter(m=>new RegExp('\\b'+m+'\\b').test(n));
 if(two.length>1)return R(two.map(m=>{const p=C.products.filter(p=>/^PlayStation 5/.test(p.cat)&&N(p.cat).includes(m)).sort((a,b)=>a.price-b.price)[0];return p?`<b>${E(p.name)}</b> : ${eur(p.price)}<br>${E(String(p.desc||'').split('. ')[0])}`:''}).join('<br><br>'),['Aide-moi à choisir','Livraison']);
 if(/conseil|aide moi|choisir|cadeau|hesite|offrir/.test(n)){if(/ps ?5|console/.test(n)){ctx={ask:'budget',cat:'console'};return R('Je te guide. Quel budget maximum pour la console ?',['Moins de 500 €','Moins de 650 €','Peu importe'])}
  ctx={ask:'type'};return R('Avec plaisir. Tu cherches quoi ?',['Une console','Une manette','Un casque'])}
 if(/livr|retour|garanti|rembours|panne|commande|paiement|payer|promo|code|budget|euro/.test(n))return null;
 const found=CATS.find(c=>c[1].test(n)),follow=/moins cher|plus cher|en stock|\ben (noir|blanc|rouge|bleu|rose)/.test(n),k=found?.[0]||(follow&&ctx.cat);
 if(!k)return null;ctx={cat:k};let l=inCat(k),note='';
 const m=k==='console'&&n.match(/\b(pro|slim|digital)\b/);if(m)l=l.filter(p=>N(p.cat).includes(m[1]));
 const col=n.match(/\b(noir|blanc|rouge|bleu|rose)/);if(col){const re=new RegExp({noir:'noir|black',blanc:'blanc|white',rouge:'rouge|red\\b',bleu:'bleu|blue',rose:'rose|pink'}[col[1]]),f=l.filter(p=>re.test(N(p.name)));if(f.length)l=f;else note=`Je ne trouve pas ce coloris (${col[1]}) dans les noms des modèles. `}
 const words=n.split(' ').filter(w=>w.length>3&&!/manette|dualsense|casque|console|playstation|cher|stock|noir|blanc|rouge|bleu|rose/.test(w)),named=l.filter(p=>words.some(w=>N(p.name).split(' ').includes(w)));if(named.length)l=named;
 if(/en stock|dispo/.test(n))l=l.filter(p=>p.stock>0);
 l=[...l].sort((a,b)=>/plus cher|meilleur/.test(n)?b.price-a.price:a.price-b.price);
 return l.length?R(note+list(l.slice(0,4))+(l.length>4?'<br>'+A('#/boutique','Voir tout'):''),FOLLOW):null}
BOT.reply=(q,engine,R)=>{const c=BOT.custom(q);if(c)return R(c);const f=BOT.fix(q),s=smart(f);if(s)return R(s.html,s.chips);
 const r=engine(f);return r.html.includes('pas bien compris')?R(`Je n’ai pas encore la réponse à ça. Reformule, choisis un sujet ou ${team()}.`,['Aide-moi à choisir','Livraison','Retours et garantie','Parler à l’équipe']):r};
})();
