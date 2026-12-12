// Stockage clé-valeur (Netlify Blobs en ligne, mémoire pour les tests), même interface que sqlStore() et memoryStore().
// Une ligue = un document JSON (membres, événements, pronos, votes, messages). Chaque écriture relit le document
// et ne l'enregistre que s'il n'a pas changé entre-temps (étiquette « etag »), sinon elle recommence.
//
// Clés :  L/<ligue>  document de ligue   ·  I/<code>  code d'invitation → ligue
//         A/<e-mail> compte              ·  X/<compte> index du compte (e-mail, ligues, sessions)
//         S/<jeton haché> session → compte
const copy=x=>x==null?x:JSON.parse(JSON.stringify(x));
const GLOBAL='__global__';

/** KV en mémoire, avec étiquettes : sert aux tests et à la simulation. */
export function memoryKV({jitter=false}={}){
 const M=new Map();let n=0;const wait=()=>jitter?new Promise(r=>setTimeout(r,Math.random()*4)):null;
 return {
  async get(k){await wait();const v=M.get(k);return v?{data:copy(v.data),etag:v.etag}:null;},
  async set(k,data,c={}){await wait();const cur=M.get(k);if(c.ifNew&&cur)return false;if(c.ifMatch&&(!cur||cur.etag!==c.ifMatch))return false;M.set(k,{data:copy(data),etag:'e'+(++n)});return true;},
  async del(k){M.delete(k);},
  async list(prefix){return [...M.keys()].filter(k=>k.startsWith(prefix));}
 };
}
/** KV branché sur un magasin Netlify Blobs (getStore({name, consistency:'strong'})). */
export function blobsKV(store){
 return {
  async get(k){const r=await store.getWithMetadata(k,{type:'json'});return r?{data:r.data,etag:r.etag}:null;},
  async set(k,data,c={}){const r=await store.setJSON(k,data,c.ifNew?{onlyIfNew:true}:c.ifMatch?{onlyIfMatch:c.ifMatch}:{});return r?.modified!==false;},
  async del(k){await store.delete(k);},
  async list(prefix){const out=[];for await(const page of store.list({prefix,paginate:true}))for(const b of page.blobs)out.push(b.key);return out;}
 };
}

export function kvStore(kv){
 const cache=new Map();
 const get=k=>{if(!cache.has(k))cache.set(k,kv.get(k));return cache.get(k).then(copy);};
 const drop=k=>cache.delete(k);
 const set=async(k,d,c)=>{drop(k);return kv.set(k,d,c);};
 const del=async k=>{drop(k);await kv.del(k);};
 const doc=async id=>(await get('L/'+id))?.data??null;
 /** Lecture-modification-écriture d'une clé. fn renvoie la valeur à rendre ; elle modifie d dans la foulée. */
 async function mut(k,fn){
  for(let i=0;i<12;i++){
   drop(k);const cur=await kv.get(k);if(!cur)return fn(null);
   const d=cur.data,out=fn(d);if(out===false||out===undefined)return out;
   if(await kv.set(k,d,{ifMatch:cur.etag})){drop(k);return out;}
   await new Promise(r=>setTimeout(r,10+Math.random()*40*(i+1)));
  }
  throw Error('Trop d’écritures simultanées, réessaie.');
 }
 const league=fn=>id=>mut('L/'+id,d=>d?fn(d):false);
 const keyOf=(m,e)=>m+'|'+e;
 async function index(account,fn){return mut('X/'+account,d=>d?(fn(d),true):false);}
 return {
  async league(id){if(!id)return null;const d=await doc(id);return d?d.league:null;},
  async ensureLeague(l){if(!await doc(l.id))await set('L/'+l.id,{league:{...l},members:[],events:[],entries:{},votes:{},posts:[]},{ifNew:true});},
  async setBareme(id,b){await league(d=>{d.league.bareme=b;return true;})(id);},
  async allLeagues(){const out=[];for(const k of (await kv.list('L/')).filter(k=>!k.startsWith('L/__')).slice(0,1000)){const d=(await kv.get(k))?.data;if(d?.league)out.push({...d.league,id:d.league.id||k.slice(2),players:d.members.length});}return out.sort((a,b)=>(b.created||0)-(a.created||0));},
  async leagueByInvite(code){const r=await get('I/'+code);return r?this.league(r.data):null;},
  async createLeague(l,admin,events){
   if(!await set('I/'+l.invite,l.id,{ifNew:true}))throw Error('Code d’invitation déjà pris');
   await set('L/'+l.id,{league:l,members:[admin],events:copy(events),entries:{},votes:{},posts:[]},{ifNew:true});
   if(admin.account)await index(admin.account,x=>{x.leagues=[...new Set([l.id,...x.leagues])];});
  },
  async addMember(m,max){
   if(m.league===GLOBAL&&!await doc(GLOBAL))await set('L/'+GLOBAL,{league:{id:GLOBAL,invite:'',name:'',created:0},members:[],events:[],entries:{},votes:{},posts:[]},{ifNew:true});
   const ok=await league(d=>{if(d.members.length>=max||d.members.some(x=>x.nickkey===m.nickkey||(m.account&&x.account===m.account)))return false;d.members.push(m);return true;})(m.league);
   if(ok&&m.account)await index(m.account,x=>{x.leagues=[...new Set([m.league,...x.leagues])];});
   return !!ok;
  },
  async memberByToken(){return null;},
  async claimMember(){return false;},
  async memberOf(account,id){const d=await doc(id);const m=d?.members.find(x=>x.account===account);return m?{id:m.id,league:id,nick:m.nick,role:m.role}:null;},
  async leaguesOf(account){
   const x=(await get('X/'+account))?.data;if(!x)return [];
   const out=[];for(const id of x.leagues.slice(0,50)){const d=await doc(id);const m=d?.members.find(y=>y.account===account);if(m)out.push({id,name:d.league.name,role:m.role,nick:m.nick});}
   return out;
  },
  async members(id){const d=await doc(id);return d?d.members.slice().sort((a,b)=>a.created-b.created).map(({tokenhash,account,...m})=>m):[];},
  async promoteOldest(id,account){await league(d=>{const l=d.members.filter(m=>m.account!==account).sort((a,b)=>a.created-b.created);if(!l.length||l.some(m=>m.role==='admin'))return false;l[0].role='admin';return true;})(id);},
  // Comptes et sessions
  async createAccount(a){if(!await set('A/'+a.emailkey,a,{ifNew:true}))return false;await set('X/'+a.id,{emailkey:a.emailkey,leagues:[],sessions:[]});return true;},
  async accountByEmail(key){return (await get('A/'+key))?.data??null;},
  async accountBySession(h){const s=(await get('S/'+h))?.data;return s?(await get('A/'+s.emailkey))?.data??null:null;},
  async addSession(h,account,now){const x=(await get('X/'+account))?.data;if(!x)return;await set('S/'+h,{account,emailkey:x.emailkey,created:now});await index(account,y=>{y.sessions=[h,...y.sessions].slice(0,30);});},
  async deleteSession(h){await del('S/'+h);},
  async eventEntries(ev){const out=[];for(const k of (await kv.list('L/')).slice(0,2000)){const d=(await kv.get(k))?.data;if(!d?.league)continue;const by=new Map(d.members.map(m=>[m.id,m]));for(const [key,v] of Object.entries(d.entries||{})){const [mid,e]=key.split('|');const m=by.get(mid);if(e!==ev||!m?.account)continue;out.push({data:v.data,account:m.account,league:d.league.id||k.slice(2),mnick:m.nick,bareme:d.league.bareme??null,nick:m.nick});}}return out;},
  async metaList(p){const out=[];for(const k of await kv.list('M/'+p))out.push({key:k.slice(2),value:(await get(k))?.data??null});return out;},
  async metaKeys(p){return (await kv.list('M/'+p)).map(k=>k.slice(2));},
  async getMeta(k){return (await get('M/'+k))?.data??null;},
  async setMeta(k,v){if(v==null)await del('M/'+k);else await set('M/'+k,v);},
  async setPassword(id,pwhash,salt){const x=(await get('X/'+id))?.data;if(!x)return;await mut('A/'+x.emailkey,a=>{Object.assign(a,{pwhash,salt});return true;});for(const h of x.sessions||[])await del('S/'+h);},
  async updateAccount(id,v){const x=(await get('X/'+id))?.data;if(x)await mut('A/'+x.emailkey,a=>{Object.assign(a,v);return true;});},
  async deleteAccount(id){
   const x=(await get('X/'+id))?.data;if(!x)return;
   for(const lid of x.leagues)await league(d=>{const mine=new Set(d.members.filter(m=>m.account===id).map(m=>m.id));if(!mine.size)return false;
    d.members=d.members.filter(m=>!mine.has(m.id));d.posts=d.posts.filter(p=>!mine.has(p.member));
    for(const k of Object.keys(d.entries))if(mine.has(k.split('|')[0]))delete d.entries[k];for(const k of Object.keys(d.votes))if(mine.has(k.split('|')[0]))delete d.votes[k];return true;})(lid);
   for(const h of x.sessions)await del('S/'+h);
   await del('A/'+x.emailkey);await del('X/'+id);
  },
  async exportAccounts(){
   const out=[];for(const k of await kv.list('A/')){const a=(await kv.get(k))?.data;if(!a)continue;const x=(await kv.get('X/'+a.id))?.data;
    out.push({email:a.email,first:a.first,last:a.last,nick:a.nick||'',optin:a.optin,created:a.created,ids:x?.leagues||[],leagues:x?.leagues.length??0});}
   return out.sort((a,b)=>a.created-b.created);
  },
  // Événements
  async events(id){const d=await doc(id);return d?d.events.slice().sort((a,b)=>a.pos-b.pos):[];},
  async event(id,ev){const d=await doc(id);return d?.events.find(e=>e.id===ev)??null;},
  async putEvent(row,rev){
   if(rev===null&&!await doc(row.league))await set('L/'+row.league,{league:{id:row.league,invite:'',name:'',created:0},members:[],events:[],entries:{},votes:{},posts:[]},{ifNew:true});
   return !!await league(d=>{const i=d.events.findIndex(e=>e.id===row.id);
    if(rev===null){if(i>=0)return false;d.events.push(copy(row));return true;}
    if(i<0||d.events[i].rev!==rev)return false;d.events[i]=copy(row);return true;})(row.league);
  },
  async removeMember(id,mid){return !!await league(d=>{const n=d.members.length;d.members=d.members.filter(x=>x.id!==mid);if(d.members.length===n)return false;for(const k of Object.keys(d.entries))if(k.startsWith(mid+'|'))delete d.entries[k];for(const k of Object.keys(d.votes||{}))if(k.startsWith(mid+'|'))delete d.votes[k];d.posts=(d.posts||[]).filter(p=>p.member!==mid);return true;})(id);},
  async deleteEvent(id,ev){await league(d=>{const n=d.events.length;d.events=d.events.filter(e=>e.id!==ev);if(d.events.length===n)return false;
   for(const k of Object.keys(d.entries))if(k.endsWith('|'+ev))delete d.entries[k];for(const k of Object.keys(d.votes))if(k.endsWith('|'+ev))delete d.votes[k];return true;})(id);},
  // Pronos et votes (la ligue est passée en dernier argument par le cœur du jeu)
  async entries(id){const d=await doc(id);return d?Object.entries(d.entries).map(([k,v])=>({member:k.split('|')[0],event:k.split('|')[1],data:v.data,updated:v.updated})):[];},
  async entry(member,ev,id){const d=await doc(id);return d?.entries[keyOf(member,ev)]?.data??null;},
  async putEntry(member,ev,data,now,g,id){
   const closed=e=>!e||e.phase!==g.phase||(g.lockAfter!==undefined&&e.lockAt<=g.lockAfter);
   // Événement du catalogue : il vit dans un autre document, on le vérifie juste avant d'écrire.
   if(!(await doc(id))?.events.some(x=>x.id===ev)){drop('L/'+GLOBAL);const e=(await doc(GLOBAL))?.events.find(x=>x.id===ev);if(closed(e))return false;
    return !!await league(d=>{d.entries[keyOf(member,ev)]={data:copy(data),updated:now};return true;})(id);}
   return !!await league(d=>{const e=d.events.find(x=>x.id===ev);if(closed(e))return false;
    d.entries[keyOf(member,ev)]={data:copy(data),updated:now};return true;})(id);
  },
  async votes(id){const d=await doc(id);return d?Object.entries(d.votes).map(([k,v])=>({member:k.split('|')[0],event:k.split('|')[1],data:v})):[];},
  async vote(member,ev,id){const d=await doc(id);return d?.votes[keyOf(member,ev)]??null;},
  async putVote(member,ev,data,id){await league(d=>{d.votes[keyOf(member,ev)]=copy(data);return true;})(id);},
  // Chat
  async posts(id,limit){const d=await doc(id);if(!d)return [];const nick=new Map(d.members.map(m=>[m.id,m.nick]));return d.posts.slice().sort((a,b)=>b.created-a.created).slice(0,limit).map(p=>({...p,nick:nick.get(p.member)??'?'}));},
  async addPost(p,gap,keep){
   return !!await league(d=>{if(d.posts.some(x=>x.member===p.member&&x.created>p.created-gap))return false;
    d.posts.push({...p});d.posts.sort((a,b)=>b.created-a.created);d.posts=d.posts.slice(0,keep);return true;})(p.league);
  },
  async removePost(pid,id,member,isAdmin){return !!await league(d=>{const i=d.posts.findIndex(p=>p.id===pid&&(isAdmin||p.member===member));if(i<0)return false;d.posts.splice(i,1);return true;})(id);}
 };
}
