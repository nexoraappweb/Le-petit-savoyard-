// Vérifie que chaque lien interne et chaque ressource de dist/ existe.
import {readdirSync,readFileSync,existsSync,statSync} from 'node:fs';import {join} from 'node:path';
const B=process.env.BASE_PATH||'',walk=d=>readdirSync(d).flatMap(n=>statSync(join(d,n)).isDirectory()?walk(join(d,n)):[join(d,n)]);
let bad=0,n=0;for(const f of walk('dist').filter(f=>f.endsWith('.html'))){for(const [,u] of readFileSync(f,'utf8').matchAll(/(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g)){if(!u.startsWith('/')||(B&&!u.startsWith(B)))continue;n++;let p=join('dist',u.slice(B.length));if(existsSync(p)&&statSync(p).isDirectory())p=join(p,'index.html');if(!existsSync(p)){bad++;console.log('LIEN CASSÉ',f,u)}}}
console.log(n+' liens vérifiés, '+bad+' cassé(s)');process.exit(bad?1:0);
