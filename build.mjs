// Assemble le Worker : modules serveur intégrés, fichiers du site servis depuis la mémoire.
import {readFile,mkdir,writeFile,copyFile} from 'node:fs/promises';
const root=new URL('./',import.meta.url);
const read=name=>readFile(new URL(name,root),'utf8');
const mkdirp=name=>mkdir(new URL(name,root),{recursive:true});
const files={
 '/':['src/index.html','text/html; charset=utf-8'],
 '/style.css':['src/style.css','text/css; charset=utf-8'],
 '/app.mjs':['src/app.mjs','text/javascript; charset=utf-8'],
 '/game.mjs':['src/game.mjs','text/javascript; charset=utf-8'],
 '/core.mjs':['src/core.mjs','text/javascript; charset=utf-8'],
 '/memory.mjs':['src/memory.mjs','text/javascript; charset=utf-8'],
 '/icon.svg':['src/icon.svg','image/svg+xml']
};
const assets=Object.fromEntries(await Promise.all(Object.entries(files).map(async([url,[path,ct]])=>[url,[await read(path),ct]])));
// Chaque module devient une fonction qui renvoie ses exports ; les imports deviennent des déstructurations.
async function wrap(name){
 const src=await read('src/'+name+'.mjs');
 const names=[...src.matchAll(/^export (?:async function|function|const|let|class) (\w+)/gm)].map(m=>m[1]);
 const body=src.replace(/^import \{([^}]+)\} from '\.\/(\w+)\.mjs';$/gm,(_,list,mod)=>'const {'+list.replace(/\bas\b/g,':')+'}=M_'+mod+';').replace(/^export /gm,'');
 if(/^\s*(import|export)\b/m.test(body))throw Error('Import/export non pris en charge dans '+name);
 return 'const M_'+name+'=(()=>{\n'+body+'\nreturn {'+names.join(',')+'};})();\n';
}
const CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'";
const runtime=(await wrap('game'))+(await wrap('core'))+(await wrap('api'))+`
const assets=${JSON.stringify(assets)};
const api=M_api.createAPI();
export default {
 async fetch(req,env){
  const u=new URL(req.url);
  if(u.pathname.startsWith('/api/'))return await api(req,env);
  if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Méthode non autorisée',{status:405});
  const a=Object.hasOwn(assets,u.pathname)?assets[u.pathname]:null;
  if(!a)return new Response('Introuvable',{status:404});
  return new Response(req.method==='HEAD'?null:a[0],{headers:{
   'content-type':a[1],'cache-control':u.pathname==='/'?'no-store':'public, max-age=120',
   'content-security-policy':${JSON.stringify(CSP)},
   'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'
  }});
 }
};`;
// Version Netlify : fichiers du site dans dist/public, avec les en-têtes de sécurité dans _headers.
await mkdirp('dist/public/');
for(const [url,[path]] of Object.entries(files))await writeFile(new URL('dist/public/'+(url==='/'?'index.html':url.slice(1)),root),await read(path));
await writeFile(new URL('dist/public/_headers',root),['/*','  Content-Security-Policy: '+CSP,'  X-Content-Type-Options: nosniff','  Referrer-Policy: no-referrer','  X-Robots-Tag: noindex, nofollow','/','  Cache-Control: no-store','/index.html','  Cache-Control: no-store',''].join('\n'));
await mkdirp('dist/server/');await mkdirp('dist/.openai/');
await writeFile(new URL('dist/server/index.js',root),runtime);
try{await copyFile(new URL('.openai/hosting.json',root),new URL('dist/.openai/hosting.json',root));}
catch(e){if(e.code!=='ENOENT')throw e;await copyFile(new URL('hosting.example.json',root),new URL('dist/.openai/hosting.json',root)).catch(e2=>{if(e2.code!=='ENOENT')throw e2;});}
