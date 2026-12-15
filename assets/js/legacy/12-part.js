/* admin : les zones de texte s’agrandissent toutes seules selon leur contenu */
(()=>{const g=t=>{t.style.height='auto';t.style.height=Math.min(t.scrollHeight+2,440)+'px'},all=()=>document.querySelectorAll('#main .admin textarea.field').forEach(g);
const m=document.getElementById('main');if(m)new MutationObserver(all).observe(m,{childList:true,subtree:true});
document.addEventListener('input',e=>{if(e.target.matches&&e.target.matches('#main .admin textarea.field'))g(e.target)})})();
