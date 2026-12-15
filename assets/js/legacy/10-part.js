
document.addEventListener('change',async e=>{const d=e.target.dataset,i=d.avp??d.avs;if(i===undefined)return;const r=C.lists.Avis[i];for(let n=0;n<5;n++)r[n]??='';
if(d.avs!==undefined)r[4]=e.target.value;else{const f=e.target.files[0];if(!f)return;try{const b=await createImageBitmap(f),q=Math.min(1,1600/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=b.width*q;c.height=b.height*q;c.getContext('2d').drawImage(b,0,0,c.width,c.height);r[3]=c.toDataURL('image/jpeg',.9)}catch(_){return alert('Photo illisible, essaie en JPG ou PNG.')}}save();route()});
document.addEventListener('click',e=>{const t=e.target.closest('[data-avx]');if(t){C.lists.Avis[t.dataset.avx][3]='';save();route()}});
