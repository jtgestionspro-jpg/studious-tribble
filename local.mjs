// Serveur de test sur un seul ordinateur (mêmes routes que le Worker). Ne pas exposer.
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from './dist/server/index.js';
import {createAPI} from './src/api.mjs';
const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON;');
for(const f of readdirSync(new URL('./drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL('./drizzle/'+f,import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {first:async()=>s.get(...args)??null,all:async()=>({results:s.all(...args)}),run:async()=>({meta:{changes:Number(s.run(...args).changes)}})};}};},async batch(items){db.exec('BEGIN');try{const out=[];for(const st of items)out.push(await st.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
const at=process.env.CLUB_NOW?Date.parse(process.env.CLUB_NOW):0,start=Date.now();
if(process.env.CLUB_NOW&&!Number.isFinite(at))throw Error('CLUB_NOW invalide');
const api=createAPI(()=>at?at+Date.now()-start:Date.now());
const port=Number(process.env.PORT||8805),host='127.0.0.1:'+port;
http.createServer(async(req,res)=>{
 if(req.headers.host!==host){res.writeHead(400);res.end('Utilise http://'+host);return;}
 try{
  const path=new URL(req.url,'http://'+host);
  const x=new Request(path,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})});
  const out=path.pathname.startsWith('/api/')?await api(x,{DB,OWNER_EMAILS:process.env.OWNER_EMAILS??'',OWNER_KEY:process.env.OWNER_KEY,CUSTOM_EVENTS:process.env.CUSTOM_EVENTS}):await worker.fetch(x,{DB});
  res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));
 }catch{res.writeHead(500);res.end('Erreur du serveur local');}
}).listen(port,'127.0.0.1',()=>console.log('Prototype local : http://'+host));
