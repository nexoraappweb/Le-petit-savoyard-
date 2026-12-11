// Pont Supabase : contenu du site + médias partagés avec tous les visiteurs (écriture réservée à l’admin par les règles RLS)
(()=>{if(!window.supabase||!window.CD_CONFIG)return;
const K=CD_CONFIG,sb=supabase.createClient(K.SUPABASE_URL,K.SUPABASE_ANON_KEY),X={sb,is:false,user:false,empty:false,err:false};
let A,R,busy=0,dirty=0;const memo=new Map();
X.admin=()=>A??=(async()=>{const{data:{session}}=await sb.auth.getSession();X.user=!!session;if(!session)return false;const{data}=await sb.from('admins').select('user_id').maybeSingle();return X.is=!!data})().catch(()=>false);
X.content=()=>R??=Promise.race([sb.from('site_content').select('value').eq('key','content').maybeSingle().then(r=>{if(r.error){X.err=true;return null}X.empty=!r.data;return r.data?.value||null}),new Promise(r=>setTimeout(()=>{X.err=true;r(null)},6000))]).catch(()=>{X.err=true;return null});
const ext=t=>({'image/png':'png','image/webp':'webp','image/jpeg':'jpg','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mp4'})[t]||'bin';
X.up=async(bk,b,tag)=>{const p=`${tag}/${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}.${ext(b.type)}`,{error}=await sb.storage.from(bk).upload(p,b,{contentType:b.type==='video/quicktime'?'video/mp4':(b.type||'application/octet-stream'),cacheControl:'31536000'});if(error)throw error;return sb.storage.from(bk).getPublicUrl(p).data.publicUrl};
const upD=(bk,u,tag)=>{if(!memo.has(u))memo.set(u,fetch(u).then(r=>r.blob()).then(b=>X.up(bk,b,tag)).catch(e=>{memo.delete(u);throw e}));return memo.get(u)};
const walk=async C=>{const j=[],set=(o,k,bk,tag)=>{if(o&&typeof o[k]==='string'&&o[k].startsWith('data:'))j.push(upD(bk,o[k],tag).then(u=>{o[k]=u}))},id=p=>String(p.id||'produit').replace(/[^\w-]/g,'_');
for(const k in C.images||{})set(C.images,k,'site','images');
for(const k in C.bg||{}){set(C.bg[k],'i','site','fonds');set(C.bg[k],'v','site','fonds-videos')}
set(C.vids,'home','site','videos');
for(const p of C.products||[]){(p.images||[]).forEach((_,i)=>set(p.images,i,'products',id(p)));set(p,'vid','products',id(p)+'/video')}
await Promise.all(j)};
X.push=async C=>{if(X.err||!await X.admin())return false;if(busy){dirty=1;return busy}busy=(async()=>{do{dirty=0;await walk(C);const{error}=await sb.from('site_content').upsert({key:'content',value:C});if(error)throw error}while(dirty);return true})().finally(()=>busy=0);return busy};
X.gate=()=>{if(!X.user)location.replace('admin-connexion.html?next='+encodeURIComponent('index.html#/admin'));return X.user?'<div class="wrap pg narrow"><h2>Accès réservé</h2><p class="card">Ce compte n’a pas les droits administrateur.</p><button class="btn" onclick="CLOUD.sb.auth.signOut().then(()=>location.href=\'admin-connexion.html\')">Changer de compte</button></div>':'<div class="wrap pg narrow"><h2>Espace administrateur</h2><p class="card">Redirection vers la connexion…</p><a class="btn" href="admin-connexion.html?next=index.html%23%2Fadmin">Connexion administrateur</a></div>'};
document.addEventListener('click',async e=>{const a=e.target.closest?.('a.acc');if(!a)return;e.preventDefault();const{data:{session}}=await sb.auth.getSession();location.href=session?'mon-compte.html':'connexion.html?next=mon-compte.html'},true);
window.CLOUD=X})();
