
document.addEventListener('submit',async e=>{const f=e.target;if(!f.matches('[data-ct]'))return;e.preventDefault();
const d=new FormData(f),o=f.querySelector('.cto'),b=f.querySelector('button'),url=(T('Contact formulaire')||'').trim(),mail=(T('Contact e-mail')||'').trim(),wa=waNum(T('Contact WhatsApp')||''),
txt=`${d.get('message')}\n\n${d.get('nom')} (${d.get('email')})${d.get('commande')?'\nCommande : '+d.get('commande'):''}`;
if(/^https:\/\//.test(url)){b.disabled=true;o.textContent='Envoi…';try{const r=await fetch(url,{method:'POST',body:d,headers:{Accept:'application/json'}});if(!r.ok)throw 0;f.reset();o.textContent='Message envoyé ✓'}catch(_){o.textContent='L’envoi a échoué. Réessaie ou utilise un autre moyen de contact.'}b.disabled=false}
else if(mail){location.href=`mailto:${mail}?subject=${encodeURIComponent(d.get('sujet'))}&body=${encodeURIComponent(txt)}`;o.textContent='Ton application mail s’ouvre : appuie sur Envoyer pour terminer.'}
else if(wa){open(`https://wa.me/${wa}?text=${encodeURIComponent(d.get('sujet')+' : '+txt)}`,'_blank');o.textContent='Termine l’envoi dans WhatsApp.'}
else o.textContent='Message non envoyé : le formulaire n’est pas encore relié.'},true);
