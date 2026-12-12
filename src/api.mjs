// API HTTP du Worker : branche les règles de core.mjs sur la base D1.
import {createCore,fail,hash} from './core.mjs';
const MAX=24000;
const j=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const parse=(s,d)=>{try{return s==null?d:JSON.parse(s);}catch{return d;}};
async function body(req){
 if(!String(req.headers.get('content-type')).toLowerCase().startsWith('application/json'))throw fail(415,'Format de requête invalide.');
 if(Number(req.headers.get('content-length'))>MAX)throw fail(413,'Requête trop grande.');
 const reader=req.body?.getReader();if(!reader)throw fail(400,'Données manquantes.');
 const chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX){await reader.cancel();throw fail(413,'Requête trop grande.');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const dec=new TextDecoder();let text='';for(const c of chunks)text+=dec.decode(c,{stream:true});text+=dec.decode();
 try{const x=JSON.parse(text);if(!x||typeof x!=='object'||Array.isArray(x))throw Error();return x;}catch{throw fail(400,'Données invalides.');}
}
const evRow=r=>r&&({id:r.id,league:r.league,ref:r.ref,def:parse(r.def,null),bareme:r.bareme,lockAt:r.lock_at,phase:r.phase,results:parse(r.results,{}),rev:r.rev,pos:r.pos,created:r.created});
/** Stockage D1 (SQLite). Mêmes méthodes que memoryStore(). */
export function sqlStore(db){
 const st=(q,...v)=>db.prepare(q).bind(...v);
 const one=(q,...v)=>st(q,...v).first();
 const all=async(q,...v)=>(await st(q,...v).all()).results;
 const run=async(q,...v)=>(await st(q,...v).run()).meta.changes;
 return {
  league:id=>one('SELECT id,invite,name,created,bareme FROM leagues WHERE id=?',id),
  ensureLeague:async l=>{await run('INSERT OR IGNORE INTO leagues(id,invite,name,created,close12,close5,bareme) VALUES(?,?,?,?,0,0,?)',l.id,l.invite,l.name,l.created,l.bareme??null);},
  setBareme:async(id,b)=>{await run('UPDATE leagues SET bareme=? WHERE id=?',b,id);},
  allLeagues:()=>all('SELECT l.id,l.name,l.invite,l.bareme,l.open,l.created,(SELECT COUNT(*) FROM members m WHERE m.league=l.id) AS players FROM leagues l ORDER BY l.created DESC LIMIT 1000'),
  leagueByInvite:code=>one('SELECT id,invite,name FROM leagues WHERE invite=?',code),
  async createLeague(l,a,events){
   await db.batch([
    st('INSERT INTO leagues(id,invite,name,created,close12,close5,bareme,open) VALUES(?,?,?,?,0,0,?,?)',l.id,l.invite,l.name,l.created,l.bareme??null,l.open?1:0),
    st('INSERT INTO members(id,league,account,tokenhash,nick,nickkey,role,created) VALUES(?,?,?,?,?,?,?,?)',a.id,a.league,a.account,a.tokenhash,a.nick,a.nickkey,a.role,a.created),
    ...events.map(e=>st('INSERT INTO league_events(id,league,ref,def,bareme,lock_at,phase,results,rev,pos,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',e.id,e.league,e.ref,e.def?JSON.stringify(e.def):null,e.bareme,e.lockAt,e.phase,JSON.stringify(e.results),e.rev,e.pos,e.created))]);
  },
  async addMember(m,max){return !!await run('INSERT OR IGNORE INTO members(id,league,account,tokenhash,nick,nickkey,role,created) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM members WHERE league=?)<?',m.id,m.league,m.account,m.tokenhash,m.nick,m.nickkey,m.role,m.created,m.league,max);},
  memberByToken:h=>one('SELECT id,league,account,nick,role FROM members WHERE tokenhash=?',h),
  memberOf:(account,league)=>one('SELECT id,league,nick,role FROM members WHERE account=? AND league=?',account,league),
  leaguesOf:account=>all('SELECT l.id,l.name,m.role,m.nick FROM members m JOIN leagues l ON l.id=m.league WHERE m.account=? ORDER BY m.created DESC LIMIT 50',account),
  async claimMember(id,account,league){return !!await run('UPDATE members SET account=? WHERE id=? AND account IS NULL AND NOT EXISTS(SELECT 1 FROM members WHERE league=? AND account=?)',account,id,league,account);},
  async createAccount(a){return !!await run('INSERT OR IGNORE INTO accounts(id,email,emailkey,first,last,pwhash,salt,optin,terms_at,created,nick) VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.id,a.email,a.emailkey,a.first,a.last,a.pwhash,a.salt,a.optin,a.terms_at,a.created,a.nick||null);},
  accountByEmail:key=>one('SELECT * FROM accounts WHERE emailkey=?',key),
  accountBySession:h=>one('SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.tokenhash=?',h),
  async addSession(h,account,now){await run('INSERT INTO sessions(tokenhash,account,created) VALUES(?,?,?)',h,account,now);},
  async deleteSession(h){await run('DELETE FROM sessions WHERE tokenhash=?',h);},
  async promoteOldest(league,account){await run("UPDATE members SET role='admin' WHERE id=(SELECT id FROM members WHERE league=? AND (account IS NULL OR account<>?) ORDER BY created,rowid LIMIT 1) AND NOT EXISTS(SELECT 1 FROM members WHERE league=? AND role='admin' AND (account IS NULL OR account<>?))",league,account,league,account);},
  async updateAccount(id,x){await run('UPDATE accounts SET first=?,last=?,optin=?,nick=? WHERE id=?',x.first,x.last,x.optin,x.nick??null,id);},
  async deleteAccount(id){
   const mem='(SELECT id FROM members WHERE account=?)';
   await db.batch([st('DELETE FROM posts WHERE member IN '+mem,id),st('DELETE FROM votes WHERE member IN '+mem,id),st('DELETE FROM entries WHERE member IN '+mem,id),
    st('DELETE FROM members WHERE account=?',id),st('DELETE FROM sessions WHERE account=?',id),st('DELETE FROM accounts WHERE id=?',id)]);
  },
  async exportAccounts(){
   const rows=await all('SELECT a.id,a.email,a.first,a.last,a.nick,a.optin,a.created FROM accounts a ORDER BY a.created'),ms=await all('SELECT account,league FROM members WHERE account IS NOT NULL'),by=new Map();
   for(const m of ms){if(!by.has(m.account))by.set(m.account,[]);by.get(m.account).push(m.league);}
   return rows.map(r=>({...r,ids:by.get(r.id)||[],leagues:(by.get(r.id)||[]).length}));
  },
  members:league=>all('SELECT id,nick,role,created FROM members WHERE league=? ORDER BY created LIMIT 100000',league),
  async events(league){return (await all('SELECT * FROM league_events WHERE league=? ORDER BY pos',league)).map(evRow);},
  async event(league,id){return evRow(await one('SELECT * FROM league_events WHERE league=? AND id=?',league,id));},
  async putEvent(e,rev){
   const v=[e.ref,e.def?JSON.stringify(e.def):null,e.bareme,e.lockAt,e.phase,JSON.stringify(e.results),e.rev];
   if(rev===null)return !!await run('INSERT OR IGNORE INTO league_events(id,league,ref,def,bareme,lock_at,phase,results,rev,pos,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',e.id,e.league,...v,e.pos,e.created);
   return !!await run('UPDATE league_events SET ref=?,def=?,bareme=?,lock_at=?,phase=?,results=?,rev=? WHERE id=? AND league=? AND rev=?',...v,e.id,e.league,rev);
  },
  eventEntries:ev=>all('SELECT e.data,m.account,m.league,m.nick AS mnick,l.bareme,a.nick,a.first,a.last FROM entries e JOIN members m ON m.id=e.member JOIN leagues l ON l.id=m.league JOIN accounts a ON a.id=m.account WHERE e.event=? LIMIT 500000',ev).then(r=>r.map(x=>({...x,data:parse(x.data,null)}))),
  async metaList(prefix){return (await all('SELECT key,value FROM meta WHERE key LIKE ? ORDER BY key LIMIT 100000',prefix+'%')).map(r=>({key:r.key,value:parse(r.value,null)}));},
  async metaKeys(prefix){return (await all('SELECT key FROM meta WHERE key LIKE ? ORDER BY key LIMIT 20000',prefix+'%')).map(r=>r.key);},
  async getMeta(k){return parse((await one('SELECT value FROM meta WHERE key=?',k))?.value,null);},
  async setMeta(k,v){if(v==null)await run('DELETE FROM meta WHERE key=?',k);else await run('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',k,JSON.stringify(v));},
  async setPassword(id,pwhash,salt){await db.batch([st('UPDATE accounts SET pwhash=?,salt=? WHERE id=?',pwhash,salt,id),st('DELETE FROM sessions WHERE account=?',id)]);},
  async removeMember(league,id){await run('DELETE FROM entries WHERE member=?',id);await run('DELETE FROM votes WHERE member=?',id);await run('DELETE FROM posts WHERE member=? AND league=?',id,league);return !!await run('DELETE FROM members WHERE id=? AND league=?',id,league);},
  async deleteEvent(league,id){await run('DELETE FROM league_events WHERE league=? AND id=?',league,id);},
  async entries(league){return (await all('SELECT e.member,e.event,e.data,e.updated FROM entries e JOIN members m ON m.id=e.member WHERE m.league=?',league)).map(r=>({...r,data:parse(r.data,null)}));},
  async entry(member,event){return parse((await one('SELECT data FROM entries WHERE member=? AND event=?',member,event))?.data,null);},
  async putEntry(member,event,data,now,g){
   return !!await run('INSERT INTO entries(member,event,data,updated) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM league_events WHERE id=? AND phase=? AND lock_at>?) ON CONFLICT(member,event) DO UPDATE SET data=excluded.data,updated=excluded.updated',
    member,event,JSON.stringify(data),now,event,g.phase,g.lockAfter??-1);
  },
  async votes(league){return (await all('SELECT o.member,o.event,o.data FROM votes o JOIN members m ON m.id=o.member WHERE m.league=?',league)).map(r=>({...r,data:parse(r.data,{})}));},
  async vote(member,event){return parse((await one('SELECT data FROM votes WHERE member=? AND event=?',member,event))?.data,null);},
  async putVote(member,event,data){await run('INSERT INTO votes(member,event,data) VALUES(?,?,?) ON CONFLICT(member,event) DO UPDATE SET data=excluded.data',member,event,JSON.stringify(data));},
  posts:(league,limit)=>all('SELECT p.id,p.member,p.body,p.created,m.nick FROM posts p JOIN members m ON m.id=p.member WHERE p.league=? ORDER BY p.created DESC LIMIT ?',league,limit),
  async addPost(p,gap,keep){
   const n=await run('INSERT INTO posts(id,league,member,body,created) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM posts WHERE member=? AND created>?)',p.id,p.league,p.member,p.body,p.created,p.member,p.created-gap);
   if(n)await run('DELETE FROM posts WHERE league=? AND id IN (SELECT id FROM posts WHERE league=? ORDER BY created DESC LIMIT -1 OFFSET ?)',p.league,p.league,keep);
   return !!n;
  },
  async removePost(id,league,member,isAdmin){return !!await run('DELETE FROM posts WHERE id=? AND league=? AND (member=? OR ?=1)',id,league,member,isAdmin?1:0);}
 };
}
// Export des comptes pour la personne qui gère le site : clé OWNER_KEY (secret du Worker), en CSV ou JSON.
const csvCell=v=>{const t=String(v??'');return /^[=+\-@\t\r]/.test(t)?"'"+t:t;};
const csv=rows=>['email;prenom;nom;accepte_infos;cree_le;ligues',...rows.map(r=>[r.email,r.first,r.last,r.optin?'oui':'non',new Date(r.created).toISOString(),r.leagues].map(v=>'"'+csvCell(v).replace(/"/g,'""')+'"').join(';'))].join('\r\n');
async function owner(req,env,u,store){
 if(req.method!=='GET')throw fail(405,'Action introuvable.');
 const key=typeof env.OWNER_KEY==='string'&&env.OWNER_KEY.length>=24?env.OWNER_KEY:'';
 const got=req.headers.get('authorization')?.replace(/^Bearer /,'')??'';
 if(!key||await hash(got)!==await hash(key))throw fail(401,'Clé d’export invalide.');
 const rows=await store.exportAccounts();
 if(u.searchParams.get('format')==='json')return j({accounts:rows.map(r=>({...r,optin:!!r.optin}))});
 return new Response('\ufeff'+csv(rows),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="comptes-qui-l-emporte.csv"','cache-control':'no-store'}});
}
const ROUTES={'GET /api/health':'health','GET /api/state':'state','GET /api/chat':'chat','POST /api/signup':'signup','POST /api/login':'login','POST /api/forgot':'forgot','POST /api/reset':'reset','GET /api/admins':'admins','POST /api/admins':'admins','GET /api/resets':'resets','GET /api/allcheck':'allcheck','GET /api/backup':'backup','GET /api/adminpick':'adminpick','POST /api/adminpick':'adminpick','GET /api/restore':'restore','POST /api/restore':'restore','GET /api/ranking':'ranking','POST /api/allcheck':'allcheck','POST /api/resetlink':'resetlink','POST /api/logout':'logout',
 'GET /api/me':'me','GET /api/users':'users','GET /api/leagues':'leagues','POST /api/kick':'kick','POST /api/account':'account','DELETE /api/account':'account','POST /api/claim':'claim','POST /api/create':'create','POST /api/join':'join','POST /api/pick':'pick','POST /api/rules':'rules','POST /api/vote':'vote',
 'POST /api/event':'event','DELETE /api/event':'event','POST /api/results':'results','POST /api/post':'post','DELETE /api/post':'post'};
/** Envoi d'e-mails par Brevo (gratuit, 300 par jour) si BREVO_API_KEY et MAIL_FROM sont réglés ; sinon rien n'est envoyé. */
function mailer(env){
 const key=env.BREVO_API_KEY,from=env.MAIL_FROM;if(!key||!from)return null;
 return async(to,subject,text)=>{const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':key,'content-type':'application/json',accept:'application/json'},body:JSON.stringify({sender:{name:'Qui l’emporte ?',email:from},to:[{email:to}],subject,textContent:text})});if(!r.ok)console.error('E-mail non envoyé',r.status,await r.text().catch(()=>''));return r.ok;};
}
/** storeFor(env) choisit le stockage : D1 sur Cloudflare (par défaut), Netlify Blobs sur Netlify. */
export function createAPI(clock=()=>Date.now(),storeFor=env=>env.DB?sqlStore(env.DB):null){
 return async function api(req,env){
  const u=new URL(req.url),m=req.method;
  try{
   const store=storeFor(env);if(!store)throw fail(503,'Le stockage du jeu n’est pas encore accessible.');
   if((m==='POST'||m==='DELETE')&&req.headers.get('origin')!==u.origin)throw fail(403,'Origine non autorisée.');
   if(u.pathname==='/api/owner/accounts')return await owner(req,env,u,store);
   const action=ROUTES[m+' '+u.pathname];
   if(!action)throw fail(u.pathname.startsWith('/api/')&&Object.keys(ROUTES).some(k=>k.endsWith(' '+u.pathname))?405:404,'Action introuvable.');
   const b=m==='GET'?{league:u.searchParams.get('league')??undefined}:await body(req);
   const token=req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]??'';
   const out=await createCore(store,clock,{owners:String(env.OWNER_EMAILS||'').split(','),origin:u.origin,mail:mailer(env),pubCache:true,customEvents:String(env.CUSTOM_EVENTS||'')==='1'})(m,action,b,token);
   return j(out.data,out.status);
  }catch(e){if(e.status)return j({error:e.message},e.status);return j({error:'Le serveur n’a pas pu traiter la demande. Réessaie.'},500);}
 };
}
