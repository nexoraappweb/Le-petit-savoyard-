// Pont Supabase : contenu du site + médias partagés avec tous les visiteurs (écriture réservée à l’admin par les règles RLS)
(()=>{if(!window.supabase||!window.CD_CONFIG)return;
const K=CD_CONFIG,sb=supabase.createClient(K.SUPABASE_URL,K.SUPABASE_ANON_KEY),X={sb,is:false,user:false,empty:false,err:false,why:''};
let A,R,busy=0,dirty=0;const memo=new Map();
const msg=e=>{const m=(e&&(e.message||e.error_description||e.error))||String(e||'');return /failed to fetch|load failed|networkerror|network request/i.test(m)?'réseau coupé ou bloqueur de pub':m};
// Délai maximum : le minuteur est toujours annulé (avant, il se déclenchait même après une réponse réussie)
const lim=(p,ms)=>{let t;return Promise.race([p,new Promise((_,j)=>{t=setTimeout(()=>j(new Error('pas de réponse après '+ms/1000+' s')),ms)})]).finally(()=>clearTimeout(t))};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
X.admin=()=>A??=(async()=>{const{data:{session}}=await sb.auth.getSession();X.user=!!session;if(!session)return false;const{data,error}=await sb.from('admins').select('user_id').maybeSingle();if(error)throw error;return X.is=!!data})().catch(e=>{A=undefined;X.why=msg(e);return false});
const lire=async()=>{const r=await sb.from('site_content').select('value').eq('key','content').maybeSingle();if(r.error)throw r.error;X.empty=!r.data;return r.data?.value||null};
X.content=()=>R??=(async()=>{let e;for(let i=0;i<2;i++){try{const v=await lim(lire(),7000);X.err=false;X.why='';return v}catch(x){e=x;if(/pas de réponse/.test(x.message))break;await wait(400)}}X.err=true;X.why=msg(e);return null})();
const ext=t=>({'image/png':'png','image/webp':'webp','image/jpeg':'jpg','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mp4'})[t]||'bin';
X.up=async(bk,b,tag)=>{const p=`${tag}/${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}.${ext(b.type)}`;let e;for(let i=0;i<2;i++){const{error}=await sb.storage.from(bk).upload(p,b,{contentType:b.type==='video/quicktime'?'video/mp4':(b.type||'application/octet-stream'),cacheControl:'31536000'});if(!error)return sb.storage.from(bk).getPublicUrl(p).data.publicUrl;e=error;if(!/fetch|network|load failed|timeout/i.test(error.message||''))break;await wait(800)}throw new Error(msg(e))};
// Allège une image avant envoi : max 1600 px, WebP si le navigateur sait l’encoder (pas Safari/Chrome iPhone), sinon JPEG (photo opaque) ou PNG réduit (détourée)
const shrink=async(b,max)=>{if(!/^image\/(png|jpeg|webp)$/.test(b.type)||typeof createImageBitmap!=='function')return b;
let im;try{im=await createImageBitmap(b)}catch(_){return b}
try{const big=Math.max(im.width,im.height);if(b.size<250e3&&big<=max)return b;
const webp=await new Promise(r=>{const c=document.createElement('canvas');c.width=c.height=1;c.toBlob(x=>r(!!x&&x.type==='image/webp'),'image/webp')});
let k=Math.min(1,max/big);if(!webp&&b.type==='image/png')k=Math.min(k,1000/big);
const w=Math.max(1,Math.round(im.width*k)),h=Math.max(1,Math.round(im.height*k)),c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(im,0,0,w,h);
let clear=false;{const t=document.createElement('canvas');t.width=t.height=48;const q=t.getContext('2d',{willReadFrequently:true});q.drawImage(im,0,0,48,48);const a=q.getImageData(0,0,48,48).data;for(let i=3;i<a.length;i+=4)if(a[i]<250){clear=true;break}}
const type=webp?'image/webp':clear?'image/png':'image/jpeg';
const o=await new Promise(r=>c.toBlob(r,type,.85));c.width=c.height=0;
return o&&o.size<b.size?o:b}finally{im.close&&im.close()}};
X.shrink=shrink;
const upD=(bk,u,tag)=>{if(!memo.has(u))memo.set(u,fetch(u).then(r=>r.blob()).then(async b=>X.up(bk,await shrink(b,1600),tag)).catch(e=>{memo.delete(u);throw e}));return memo.get(u)};
// Parcourt tout le contenu : toute image ou vidéo encore en base64 (data:) est envoyée dans Storage et remplacée par son lien public
// (produits, images, fonds, vidéos, photos des AVIS CLIENTS, packs, etc.)
const media=s=>typeof s==='string'&&/^data:(image|video)\//.test(s),sure=s=>String(s||'produit').replace(/[^\w-]/g,'_').slice(0,40);
const walk=async C=>{const jobs=[],put=(o,k,bk,tag)=>jobs.push(()=>upD(bk,o[k],tag).then(u=>{o[k]=u}));
const go=(o,path)=>{if(path.length>8)return;for(const k of Object.keys(o)){const v=o[k];
if(media(v)){const vid=v.startsWith('data:video/');let bk='site',tag;
if(path[0]==='products'&&path.length>=2){bk='products';tag=sure(C.products[path[1]]?.id)+(vid?'/video':'')}
else if(path[0]==='images')tag='images';
else if(path[0]==='bg')tag=vid?'fonds-videos':'fonds';
else if(path[0]==='vids')tag='videos';
else if(path[0]==='lists'&&path[1]==='Avis')tag='avis';
else tag=sure(path[0]||'divers');
put(o,k,bk,tag)}
else if(v&&typeof v==='object')go(v,path.concat(k))}};
go(C,[]);let i=0,d=0;const n=jobs.length,tell=()=>{try{dispatchEvent(new CustomEvent('cloud-progress',{detail:{done:d,total:n}}))}catch(_){}};
if(n)tell();
let fe;await Promise.all(Array.from({length:Math.min(2,n)},async()=>{while(i<n){const f=jobs[i++];try{await f()}catch(x){fe??=x}d++;tell()}}));if(fe)throw fe};
X.push=async C=>{if(X.err||!await X.admin())return false;if(busy){dirty=1;return busy}busy=(async()=>{do{dirty=0;await walk(C);const{error}=await sb.from('site_content').upsert({key:'content',value:C});if(error)throw new Error(msg(error))}while(dirty);return true})().finally(()=>busy=0);return busy};
X.gate=()=>{if(!X.user)location.replace('admin-connexion.html?next='+encodeURIComponent('index.html#/admin'));return X.user?'<div class="wrap pg narrow"><h2>Accès réservé</h2><p class="card">Ce compte n’a pas les droits administrateur.</p><button class="btn" onclick="CLOUD.sb.auth.signOut().then(()=>location.href=\'admin-connexion.html\')">Changer de compte</button></div>':'<div class="wrap pg narrow"><h2>Espace administrateur</h2><p class="card">Redirection vers la connexion…</p><a class="btn" href="admin-connexion.html?next=index.html%23%2Fadmin">Connexion administrateur</a></div>'};
document.addEventListener('click',async e=>{const a=e.target.closest?.('a.acc');if(!a)return;e.preventDefault();const{data:{session}}=await sb.auth.getSession();location.href=session?'mon-compte.html':'connexion.html?next=mon-compte.html'},true);
window.CLOUD=X})();
