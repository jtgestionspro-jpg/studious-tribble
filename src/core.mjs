// Règles du serveur, indépendantes du stockage : comptes, ligues, permissions, clôtures, résultats, salon.
// Le Worker les branche sur D1 (api.mjs) ; l'essai local les branche sur une mémoire (memory.mjs).
import {MF,CATALOG,LIMITS,BAR,resolve,checkDef,checkCfg,hasRes,checkPick,checkResults,leaderboard,season,isLocked,secOpen,SEC_MIN} from './game.mjs';
const RKCACHE=new Map();
export const fail=(status,message)=>Object.assign(Error(message),{status});
const clean=(x,max)=>typeof x==='string'?x.normalize('NFKC').replace(/[\x00-\x1f\x7f]/g,'').trim().replace(/\s+/g,' ').slice(0,max):'';
const hex=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,'0')).join('');
export const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const uuid=()=>crypto.randomUUID();
const normEmail=x=>{const e=typeof x==='string'?x.trim().normalize('NFKC'):'';return e.length<=120&&/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(e)?e:'';};
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
/** Mot de passe : PBKDF2-SHA-256, 100 000 itérations (maximum accepté par les Workers). */
export async function pbkdf(pw,salt){
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:100000},k,256);
 return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join('');
}

/**
 * store : objet asynchrone (voir memory.mjs pour l'interface complète).
 * Renvoie exec(method, action, body, token) → {status, data}.
 */
/** Pseudo-ligue qui porte le catalogue du site : ses événements apparaissent dans toutes les ligues. */
export const GLOBAL='__global__';
const MF_GLOBAL={id:'g-mf2027',league:GLOBAL,ref:MF.id,def:null,bareme:'potes',lockAt:MF.lockAt,phase:'open',results:{},rev:0,pos:0,created:0};
const KEEP_DONE=60*864e5;
/** La compétition publique (la pseudo-ligue du catalogue) accueille tous les comptes. */
/** Compétitions publiques, une par règle. La 1re (règle 1) est aussi le forum général et porte le catalogue. */
export const PUBLICS=[[GLOBAL,'potes'],['__pub_express__','express'],['__pub_escalier__','escalier']];
const PUBRULE=Object.fromEntries(PUBLICS),isPub=id=>Object.hasOwn(PUBRULE,id);
const PUBLIC_MAX=100000,PUBLIC_NAME='Ligue générale · Règle 2 (Express)',PUBLIC_TOP=100;

/** Administrateur de l'appli toujours reconnu, même sans OWNER_EMAILS : empreinte SHA-256 de son e-mail (l'adresse n'est pas écrite dans le code). */
const OWNER_HASHES=new Set(['69fb2cebef24ed83f3a7a1a2680efda152f0dca30b609fcdb6d32a27b1795a26','594714fdd1b395113fcbe42d4e6fb83f7a4e4ae2bf1d3d061b4b96971d6e96ac']);
/** SHA-256 synchrone (texte UTF-8 → hex), pour comparer les e-mails aux empreintes. */
export function sha256(str){
 const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
 const b=[...new TextEncoder().encode(str)],l=b.length*8;b.push(0x80);while(b.length%64!==56)b.push(0);
 for(let i=7;i>=0;i--)b.push(i>3?0:(l>>>(i*8))&255);
 let H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];const r=(x,n)=>(x>>>n)|(x<<(32-n)),w=new Array(64);
 for(let o=0;o<b.length;o+=64){
  for(let i=0;i<16;i++)w[i]=(b[o+4*i]<<24)|(b[o+4*i+1]<<16)|(b[o+4*i+2]<<8)|b[o+4*i+3];
  for(let i=16;i<64;i++){const s0=r(w[i-15],7)^r(w[i-15],18)^(w[i-15]>>>3),s1=r(w[i-2],17)^r(w[i-2],19)^(w[i-2]>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)|0;}
  let [a,c,d,e,f,g,h,k]=H;
  for(let i=0;i<64;i++){const t1=(k+(r(f,6)^r(f,11)^r(f,25))+((f&g)^(~f&h))+K[i]+w[i])|0,t2=((r(a,2)^r(a,13)^r(a,22))+((a&c)^(a&d)^(c&d)))|0;k=h;h=g;g=f;f=(e+t1)|0;e=d;d=c;c=a;a=(t1+t2)|0;}
  H=H.map((x,i)=>(x+[a,c,d,e,f,g,h,k][i])|0);
 }
 return H.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');
}
/** Cache des ligues publiques (par instance serveur) : avec des dizaines de milliers de joueurs dans la ligue générale,
 * on ne relit pas tous les membres et pronos à chaque rafraîchissement. Les données ont au plus PUB_TTL ms de retard ;
 * le prono du joueur qui regarde est toujours relu à jour. */
const PUB_TTL=8000,PUBCACHE=new Map();
/** opts.owners : e-mails des personnes qui gèrent le catalogue du site (variable OWNER_EMAILS). */
export function createCore(store,clock=()=>Date.now(),opts={}){
 const owners=new Set((opts.owners||[]).map(x=>String(x).trim().toLowerCase()).filter(Boolean));
 const isMain=acc=>!!acc&&(owners.has(acc.emailkey)||OWNER_HASHES.has(sha256(acc.emailkey)));
 // Administrateurs ajoutés depuis l'appli (liste en base, par compte).
 let coadm=null;const loadAdmins=async()=>coadm??=((await store.getMeta('admins'))||[]).filter(x=>x&&x.id);
 const isOwner=acc=>isMain(acc)||!!coadm?.some(x=>x.id===acc.id);
 const DAY=864e5,base=String(opts.origin||'');
 async function resetLink(acc,now){const t=hex(32);await store.setMeta('reset:'+await hash(t),{email:acc.emailkey,exp:now+2*DAY});return base+'/#reset='+t;}
 const resetMail=link=>'Bonjour,\n\nPour choisir un nouveau mot de passe sur « Qui l’emporte ? », ouvre ce lien (valable 48 heures) :\n'+link+'\n\nSi tu n’as rien demandé, ignore ce message.\n';
 async function queue(fn){const q=((await store.getMeta('resetreq'))||[]).filter(x=>x&&x.email);const out=fn(q)||q;await store.setMeta('resetreq',out.slice(0,100));}
 let seeded=false;const OLD_LOCK=Date.parse('2026-12-12T22:45:00+01:00');// ancienne clôture, passée à 22 h 15
 /** Événements du catalogue, avec Miss France 2027 publié d'office. */
 async function globals(now){
  if(!seeded){seeded=true;const g=now<MF.endAt?await store.event(GLOBAL,MF_GLOBAL.id):null;if(now<MF.endAt&&!g)await store.putEvent({...MF_GLOBAL,created:now},null);
   // Ancienne clôture à 21 h 10 : la Règle 1 garde ses 12 ouvertes jusqu'à 22 h 45 au plus tard (l'admin peut fermer avant).
   else if(g&&now<MF.startAt&&(g.phase==='open'||g.phase==='show')&&+g.lockAt===MF.startAt&&!hasRes(resolve(g)))await store.putEvent({...g,phase:'open',lockAt:MF.lockAt,rev:+g.rev+1},+g.rev);
   // Une seule fois : 22 h 45 → 22 h 15 (ensuite l'admin règle l'heure librement).
   if(g&&now<MF.lockAt&&g.phase==='open'&&+g.lockAt===OLD_LOCK&&!await store.getMeta('lock2215')){await store.setMeta('lock2215',{at:now});await store.putEvent({...g,lockAt:MF.lockAt,rev:+g.rev+1},+g.rev);}}
  return store.events(GLOBAL);
 }
 async function account(token){
  if(!/^[0-9a-f]{64}$/.test(token||''))throw fail(401,'Connecte-toi d’abord à ton compte.');
  const a=await store.accountBySession(await hash(token));if(!a)throw fail(401,'Ta session a expiré : reconnecte-toi.');if(!isMain(a))await loadAdmins();return a;
 }
 async function member(acc,league){
  let m=typeof league==='string'&&league.length<=60?await store.memberOf(acc.id,league):null;
  // Compétition publique : chaque compte y entre au premier passage.
  if(!m&&isPub(league)){await globals(clock());if(league!==GLOBAL)await store.ensureLeague?.({id:league,invite:league,name:'Compétition publique',created:0,bareme:PUBRULE[league]});await join(acc,league,'player',PUBLIC_MAX);m=await store.memberOf(acc.id,league);}
  if(!m)throw fail(403,'Tu ne fais pas partie de cette ligue.');m.account=acc.id;return m;
 }
 // Pseudo affiché dans la ligue : « Prénom N. », numéroté en cas de doublon.
 async function join(acc,league,role,max){
  if(acc.nick){const p=acc.nick,names=[p,...Array.from({length:8},(_,i)=>p+' '+(i+2)),...Array.from({length:5},()=>p+' #'+hex(2).toUpperCase())];return tryNames(acc,league,role,max,names);}
  const base=acc.first+' '+acc.last[0].toLocaleUpperCase('fr')+'.';
  const full=(acc.first+' '+acc.last).slice(0,40),names=[base,...Array.from({length:8},(_,i)=>base+' '+(i+2)),full,...Array.from({length:60},(_,i)=>full+' '+(i+2)),...Array.from({length:5},()=>base+' #'+hex(2).toUpperCase())];
  return tryNames(acc,league,role,max,names);
 }
 async function tryNames(acc,league,role,max,names){
  for(const nick0 of names){
   const nick=nick0,m={id:uuid(),league,account:acc.id,tokenhash:'acct:'+uuid(),nick,nickkey:nick.toLocaleLowerCase('fr'),role,created:clock()};
   if(role==='admin')return m;
   if(await store.addMember(m,max))return m;
   if(await store.memberOf(acc.id,league))return null;
   if((await store.members(league)).length>=max)throw fail(409,'La ligue est complète ('+max+' joueurs).');
  }
  throw fail(409,'Trop de joueurs portent déjà ce nom dans la ligue.');
 }

 /** L'événement tel qu'il se joue dans la ligue du membre (un événement officiel suit la règle de la ligue). */
 async function evFor(m,id){
  let {ev,row}=await event(m,id);
  if(row.league===GLOBAL){const lg=await store.league(m.league),lb=isPub(m.league)?(m.league===GLOBAL&&Object.hasOwn(BAR,lg?.bareme)?lg.bareme:PUBRULE[m.league]):Object.hasOwn(BAR,lg?.bareme)?lg.bareme:null;if(lb&&lb!==ev.bareme)ev=resolve({...row,bareme:lb});}
  return {ev,row};
 }
 /** Sauvegarde : chaque prono enregistré est copié dans un journal à part (jamais écrasé) + sa dernière version. */
 async function journal(m,evId,data,now,kind){
  try{const rec={at:now,account:m.account,nick:m.nick||'',league:m.league,member:m.id,event:evId,kind,data};
   await store.setMeta('snap:'+m.league+'|'+m.id+'|'+evId,rec);
   await store.setMeta('log:'+String(now).padStart(14,'0')+':'+hex(4),rec);}catch(e){console.log('journal',e?.message);}
 }
 async function savePick(m,id,kind,body,now){
  const {ev,row}=await evFor(m,id);
  const old=await store.entry(m.id,ev.id,m.league);
  if(kind==='second'&&!secOpen(ev,now))throw fail(409,'Le top 5 est fermé (30 min après l’annonce des 12).');
  const data=checkPick(ev,kind,body,old,now);
  if(!await store.putEntry(m.id,ev.id,data,now,kind==='second'?{phase:'second'}:{phase:'open',lockAfter:now},m.league))throw fail(409,'L’étape vient de fermer.');
  await journal(m,ev.id,data,now,kind);
  return {ev,row,data};
 }
 const part=(kind,d)=>d?(kind==='second'?{second:d.second||[]}:{qual:d.qual||[],rank:d.rank||[],bonus:d.bonus||{}}):null;
 const eqp=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 /** Compare (mode check), recopie normalement (copy) ou rattrape en tant qu'admin (fix) le prono « toutes mes ligues ».
  * En rattrapage, un prono n'est recopié que s'il a été fait quand la ligue l'acceptait encore (avant sa clôture). */
 async function syncAll(acc,rec,now,mode,only){
  const out=[];
  for(const l of await store.leaguesOf(acc.id)){
   const m=await store.memberOf(acc.id,l.id);if(!m)continue;m.account=acc.id;
   let ev,row;try{({ev,row}=await evFor(m,rec.ev));}catch{continue;}
   if(rec.rule&&ev.bareme!==rec.rule)continue;
   const name=l.id===GLOBAL?'Ligue générale':isPub(l.id)?PUBLIC_NAME:l.name;
   const cur=await store.entry(m.id,ev.id,m.league);let next=cur?{...cur}:null,st='ok';
   for(const kind of only?[only]:['pre','second']){
    // Règle 1 : pas de top 5 au tour 1 ; Express : top 5 obligatoire dès le départ.
    let want=rec[kind];if(want&&kind==='pre'&&!ev.pre)want={...want,rank:[]};
    if(!want||eqp(part(kind,cur),want)||rec.skip?.[l.id+'|'+kind])continue;
    if(kind==='pre'&&ev.pre&&(want.rank||[]).length!==ev.k){st='incomplete';continue;}
    if(kind==='second'&&!ev.second)continue;
    const fair=kind==='pre'?rec.preAt<ev.lockAt:true;
    if(mode==='check'){st=fair?'todo':'closed';continue;}
    if(mode==='copy'){try{await savePick(m,rec.ev,kind,want,now);next=await store.entry(m.id,ev.id,m.league);if(st==='ok')st='copied';}catch(e){st=e.status===400?'incomplete':'closed';}continue;}
    if(!fair){st='closed';continue;}
    next={...(next||{qual:[],rank:[],bonus:{}}),...want};st='fixed';
   }
   if(mode==='fix'&&st==='fixed'){if(!await store.putEntry(m.id,ev.id,next,now,{phase:row.phase,lockAfter:-1},m.league))st='todo';else await journal(m,ev.id,next,now,'fix');}
   if(l.id!==rec.src||st!=='ok')out.push({league:l.id,name,st});
  }
  return out;
 }
 async function session(acc,now){const t=hex(32);await store.addSession(await hash(t),acc.id,now);return t;}
 const admin=m=>{if(m.role!=='admin')throw fail(403,'Réservé à la personne qui organise la ligue.');};
 async function event(m,id){
  let row=typeof id==='string'&&id.length<=60?await store.event(m.league,id):null;
  if(!row&&typeof id==='string'&&id.length<=60)row=await store.event(GLOBAL,id);
  const ev=row&&resolve(row);
  if(!ev)throw fail(404,'Événement introuvable dans cette ligue.');return {row,ev,global:row.league===GLOBAL};
 }
 /** Un événement de ligue se gère par l'organisateur de la ligue ; un événement du catalogue, par le site. */
 function manage(m,acc,global){
  if(global){if(!isOwner(acc))throw fail(403,'Cet événement est géré par l’équipe de l’appli pour toutes les ligues.');}
  else admin(m);
 }
 async function state(m,now,acc){
  const pub=isPub(m.league),cached=pub&&opts.pubCache;
  let C=cached&&PUBCACHE.get(m.league);
  if(cached&&(!C||Date.now()-C.at>PUB_TTL)){
   const p=Promise.all([store.league(m.league),store.members(m.league),store.entries(m.league),store.votes(m.league),store.posts(m.league,60)]).then(([league,members,entries,votes,posts])=>({league,members,entries,votes,posts,ids:new Set(members.map(x=>x.id)),boards:new Map()}));
   C={at:Date.now(),p};PUBCACHE.set(m.league,C);p.catch(()=>PUBCACHE.delete(m.league));
  }
  const [own0,glob,D]=await Promise.all([pub?[]:store.events(m.league),globals(now),C?C.p:Promise.all([store.league(m.league),store.members(m.league),store.entries(m.league),store.votes(m.league),store.posts(m.league,60)]).then(([league,members,entries,votes,posts])=>({league,members,entries,votes,posts,boards:null}))]);
  const {league,votes,posts}=D;let {members,entries}=D;
  const fresh=C&&!D.ids.has(m.id);if(fresh)members=[...members,{id:m.id,nick:m.nick,role:m.role,created:m.created}];
  // Catalogue : les événements en cours et ceux terminés depuis moins de 60 jours (sauf doublon d'une ligue de la bêta).
  const own=pub?[]:own0;
  const ownRefs=new Set(own.map(r=>r.ref).filter(Boolean));
  // Les événements officiels se jouent avec la règle choisie par la ligue.
  const lb=pub?(m.league===GLOBAL&&Object.hasOwn(BAR,league?.bareme)?league.bareme:PUBRULE[m.league]):Object.hasOwn(BAR,league?.bareme)?league.bareme:null;
  const rows=[...glob.filter(r=>!(r.ref&&ownRefs.has(r.ref))&&(r.phase!=='done'||r.lockAt>now-KEEP_DONE)).map(r=>lb?{...r,bareme:lb}:r),...own];
  const evs=rows.map(resolve).filter(Boolean).sort((a,b)=>a.lockAt-b.lockAt);
  const E=C?(D.E??=new Map(entries.map(e=>[e.member+'|'+e.event,e.data]))):new Map(entries.map(e=>[e.member+'|'+e.event,e.data]));
  // Avec le cache : le prono du joueur qui regarde est relu à jour, le classement est recalculé seulement si les résultats changent.
  if(C)for(const ev of evs)E.set(m.id+'|'+ev.id,await store.entry(m.id,ev.id,m.league));
  const boards=evs.map(ev=>{
   const calc=()=>leaderboard(ev,members.map(x=>({id:x.id,nick:x.nick,data:E.get(x.id+'|'+ev.id)||null})));
   if(!D.boards)return {ev,rows:calc()};
   const sig=ev.id+'|'+ev.rev+'|'+ev.phase+'|'+ev.lockAt+'|'+ev.bareme+'|'+JSON.stringify(ev.results);let b=D.boards.get(sig);
   // Classement complet calculé une fois ; on garde le top (joueurs avec prono d'abord) et un index pour retrouver chaque joueur.
   if(!b){const all=calc();const top=all.map((r,i)=>[r,i]).sort((a,c)=>(c[0].ready?1:0)-(a[0].ready?1:0)||a[1]-c[1]).slice(0,PUBLIC_TOP).map(x=>x[0]);b={top,idx:new Map(all.map(r=>[r.id,r]))};D.boards.set(sig,b);}
   const mine=E.get(m.id+'|'+ev.id),cur=b.idx.get(m.id);let me=cur;
   if(!cur||(!!cur.ready)!==!!mine){const solo=leaderboard(ev,[{id:m.id,nick:m.nick,data:mine||null}])[0];me={...solo,rank:cur?cur.rank:solo.rank};}
   return {ev,rows:b.top.some(r=>r.id===m.id)?b.top.map(r=>r.id===m.id?me:r):[...b.top,me],precut:true};
  });
  const tally={},mine={};
  for(const v of votes){const ev=evs.find(e=>e.id===v.event);if(!ev?.votes)continue;
   for(const [k] of ev.votes){const c=v.data?.[k];if(!ev.by[c])continue;const t=(tally[ev.id]??={})[k]??={};t[c]=(t[c]||0)+1;}
   if(v.member===m.id)mine[ev.id]=v.data;}
  // Compétition publique : on n'envoie que le haut du classement, plus sa propre ligne.
  const cut=rows=>pub?rows.map((r,i)=>[r,i]).sort((a,b)=>(b[0].ready?1:0)-(a[0].ready?1:0)||a[1]-b[1]).map(x=>x[0]).filter((r,i)=>i<PUBLIC_TOP||r.id===m.id):rows;
  return {now,league:pub?{id:m.league,name:m.league===GLOBAL?'Ligue générale':PUBLIC_NAME,invite:null,public:true,bareme:lb}:{id:league.id,name:league.name,open:!!Number(league.open),invite:league.invite,bareme:lb||'potes'},me:{id:m.id,nick:m.nick,role:m.role,owner:isOwner(acc)},players:members.length,
   events:rows.filter(r=>evs.some(e=>e.id===r.id)).map(r=>({id:r.id,ref:r.ref||null,def:r.def,bareme:r.bareme,lockAt:r.lockAt,phase:r.phase,results:r.results,rev:r.rev,pos:r.pos,global:r.league===GLOBAL})),
   mine:Object.fromEntries(evs.map(ev=>[ev.id,E.get(m.id+'|'+ev.id)||null])),
   // Les pronos des autres restent secrets jusqu'à la clôture de l'événement.
   roster:!pub&&m.role==='admin'?members.map(x=>({id:x.id,nick:x.nick,role:x.role})):undefined,
   boards:Object.fromEntries(boards.map(({ev,rows,precut})=>[ev.id,(precut?rows:cut(rows)).map(r=>({id:r.id,nick:r.nick,ready:r.ready,sec:!!(r.data?.second||[]).some(Boolean),pts:r.pts,parts:r.parts,rank:r.rank,miss:r.miss,hits:r.hits,perfect:!!r.perfect,data:r.id===m.id||isLocked(ev,now)?r.data:null}))])),
   season:season(boards),votes:{tally,mine},posts:posts.map(p=>({id:p.id,member:p.member,nick:p.nick,body:p.body,created:p.created})).reverse()};
 }
 return async function exec(method,action,body={},token=''){
  try{
   const now=clock();
   if(method==='GET'&&action==='health'){await store.league('');return {status:200,data:{status:'ok'}};}
   if(method==='POST'&&action==='signup'){
    const email=normEmail(body.email),first=clean(body.first,40),last=clean(body.last,40),nick=clean(body.nick,24),pw=typeof body.password==='string'?body.password:'';
    if(!email)throw fail(400,'Vérifie ton adresse e-mail.');
    if(!first||!last)throw fail(400,'Indique ton prénom et ton nom.');
    if(body.nick!==undefined&&(!nick||nick.length<2))throw fail(400,'Choisis un pseudo d’au moins 2 caractères.');
    if(pw.length<8||pw.length>200)throw fail(400,'Choisis un mot de passe d’au moins 8 caractères.');
    if(body.terms!==true)throw fail(400,'Accepte les conditions pour créer ton compte.');
    const salt=hex(16),acc={id:uuid(),email,emailkey:email.toLowerCase(),first,last,nick:nick||null,pwhash:await pbkdf(pw,salt),salt,optin:body.optin===true?1:0,terms_at:now,created:now};
    if(!await store.createAccount(acc))throw fail(409,'Un compte existe déjà avec cet e-mail : connecte-toi.');
    // Le nouveau compte entre tout de suite dans la compétition publique (Miss France 2027 en tête).
    try{await globals(now);await join(acc,GLOBAL,'player',PUBLIC_MAX);}catch(e){console.error(e);}
    return {status:201,data:{token:await session(acc,now)}};
   }
   if(method==='POST'&&action==='login'){
    const email=normEmail(body.email),pw=typeof body.password==='string'?body.password.slice(0,200):'';
    const acc=email?await store.accountByEmail(email.toLowerCase()):null;
    const got=await pbkdf(pw,acc?.salt||'0'.repeat(32));
    if(!acc||!same(got,acc.pwhash))throw fail(401,'E-mail ou mot de passe incorrect.');
    return {status:200,data:{token:await session(acc,now)}};
   }
   // Mot de passe oublié : un lien par e-mail si l'envoi est configuré, sinon la demande attend l'administrateur.
   if(method==='POST'&&action==='forgot'){
    const email=normEmail(body.email);if(!email)throw fail(400,'Vérifie ton adresse e-mail.');
    const acc=await store.accountByEmail(email.toLowerCase());let mailed=false;
    if(acc){
     if(opts.mail){try{mailed=await opts.mail(acc.email,'Ton nouveau mot de passe · Qui l’emporte ?',resetMail(await resetLink(acc,now)));}catch(e){console.error(e);}}
     if(!mailed)await queue(q=>[{email:acc.emailkey,at:now},...q.filter(x=>x.email!==acc.emailkey&&now-x.at<7*DAY)]);
    }
    return {status:200,data:{mail:!!opts.mail}};
   }
   if(method==='POST'&&action==='reset'){
    const t=typeof body.token==='string'?body.token:'',pw=typeof body.password==='string'?body.password:'';
    if(!/^[0-9a-f]{64}$/.test(t))throw fail(400,'Ce lien n’est pas valable.');
    const key='reset:'+await hash(t),r=await store.getMeta(key);
    if(!r||!(r.exp>now))throw fail(400,'Ce lien a expiré ou a déjà servi : refais une demande.');
    if(pw.length<8||pw.length>200)throw fail(400,'Choisis un mot de passe d’au moins 8 caractères.');
    const acc=await store.accountByEmail(r.email);if(!acc)throw fail(400,'Ce compte n’existe plus.');
    const salt=hex(16);await store.setPassword(acc.id,await pbkdf(pw,salt),salt);await store.setMeta(key,null);
    await queue(q=>q.filter(x=>x.email!==acc.emailkey));
    return {status:200,data:{token:await session(acc,now)}};
   }
   const acc=await account(token);
   if(method==='POST'&&action==='logout'){await store.deleteSession(await hash(token));return {status:200,data:{out:true}};}
   // Classement général de tous les paris : meilleur score de chaque joueur (toutes ses ligues), ou cumul de ses points.
   if(method==='GET'&&action==='ranking'){
    await globals(now);const row=await store.event(GLOBAL,MF_GLOBAL.id);if(!row)return {status:200,data:{best:[],sum:[],me:null,players:0}};
    const key=row.rev+'|'+row.phase+'|'+row.lockAt+'|'+JSON.stringify(row.results);let C=opts.pubCache&&RKCACHE.get('mf');
    if(!C||C.key!==key||Date.now()-C.at>15000){
     const evs={},evOf=b=>evs[b]??=resolve({...row,bareme:b}),by=new Map();
     for(const x of await store.eventEntries(row.id)){
      const lb=isPub(x.league)?(x.league===GLOBAL&&Object.hasOwn(BAR,x.bareme)?x.bareme:PUBRULE[x.league]):Object.hasOwn(BAR,x.bareme)?x.bareme:row.bareme;
      if(!Object.hasOwn(BAR,lb)||!x.data)continue;const pts=leaderboard(evOf(lb),[{id:'x',nick:'x',data:x.data}])[0].pts||0;
      const a=by.get(x.account)||{id:x.account,nick:x.nick||(x.first?x.first+' '+String(x.last||'').charAt(0)+'.':x.mnick),best:0,sum:0,n:0};
      a.best=Math.max(a.best,pts);a.sum+=pts;a.n++;by.set(x.account,a);
     }
     const all=[...by.values()],rank=(arr,f)=>{arr.sort((p,q)=>q[f]-p[f]||q[f==='best'?'sum':'best']-p[f==='best'?'sum':'best']||p.nick.localeCompare(q.nick,'fr'));arr.forEach((x,i)=>{x['r_'+f]=i&&arr[i-1][f]===x[f]?arr[i-1]['r_'+f]:i+1;});return arr.map(x=>x.id);};
     const ob=rank([...all],'best'),os=rank([...all],'sum');
     C={key,at:Date.now(),map:new Map(all.map(x=>[x.id,x])),ob,os};if(opts.pubCache)RKCACHE.set('mf',C);
    }
    const out=(ids)=>ids.slice(0,100).map(id=>{const x=C.map.get(id);return {nick:x.nick,best:x.best,sum:x.sum,n:x.n,rb:x.r_best,rs:x.r_sum,me:id===acc.id};});
    const mine=C.map.get(acc.id);
    return {status:200,data:{now,players:C.map.size,res:hasRes(resolve(row)),best:out(C.ob),sum:out(C.os),me:mine?{nick:mine.nick,best:mine.best,sum:mine.sum,n:mine.n,rb:mine.r_best,rs:mine.r_sum}:null}};
   }
   // Contrôle de l'option « mêmes choix dans toutes mes ligues » : vérifier, puis rattraper (même le lendemain).
   if(action==='allcheck'){
    if(!isOwner(acc))throw fail(403,'Réservé à l’équipe de l’appli.');
    const fix=method==='POST'&&body.fix===true,players=[];
    for(const k of (await store.metaKeys('allpick:')).slice(0,5000)){
     const rec=await store.getMeta(k);if(!rec?.email)continue;const a=await store.accountByEmail(rec.email);if(!a||!(k==='allpick:'+a.id||k.startsWith('allpick:'+a.id+':')))continue;
     const r=await syncAll(a,rec,now,fix?'fix':'check');
     players.push({name:a.first+' '+a.last,nick:a.nick||'',email:a.email,leagues:r});
    }
    const c=st=>players.reduce((n,p)=>n+p.leagues.filter(x=>x.st===st).length,0);
    return {status:200,data:{players,ok:c('ok')+c('copied'),todo:c('todo'),fixed:c('fixed'),closed:c('closed')}};
   }
   // Sauvegarde des votes : téléchargement complet, puis vérification / restauration depuis le journal.
   // La restauration n'écrit QUE les pronos dont le journal a une version différente ; rien n'est jamais effacé.
   if(action==='backup'){
    if(!isOwner(acc))throw fail(403,'Réservé à l’équipe de l’appli.');
    const snaps=(await store.metaList('snap:')).map(x=>x.value).filter(Boolean),log=(await store.metaList('log:')).map(x=>x.value).filter(Boolean);
    const names=new Map();for(const l of await store.allLeagues())names.set(l.id,l.name);
    const cur=[];for(const r of await globals(now))for(const x of await store.eventEntries(r.id))cur.push({event:r.id,league:x.league,leagueName:x.league===GLOBAL?'Ligue générale':names.get(x.league)||x.league,account:x.account,nick:x.nick||x.mnick,name:(x.first||'')+' '+(x.last||''),data:x.data});
    return {status:200,data:{at:now,counts:{current:cur.length,snaps:snaps.length,log:log.length},current:cur,snaps,log}};
   }
   // Admin de l'appli : saisir le top 5 d'un joueur qui ne l'a pas fait (dans une ligue précise).
   if(action==='adminpick'){
    if(!isOwner(acc))throw fail(403,'Réservé à l’équipe de l’appli.');
    const lid=typeof body.league==='string'?body.league:'';const L=lid&&await store.league(lid);if(!L)throw fail(404,'Ligue introuvable.');
    const {ev,row}=await evFor({id:'',league:lid},MF_GLOBAL.id);const mem=await store.members(lid);
    if(method==='GET'){const out=[];for(const x of mem){const e=await store.entry(x.id,ev.id,lid);out.push({member:x.id,nick:x.nick,qual:e?.qual||[],second:e?.second||[]});}
     return {status:200,data:{league:lid,name:lid===GLOBAL?'Ligue générale':L.name,ann:ev.results.qual,k:ev.k,cands:ev.cands.map(c=>[c[0],c[2]]),players:out}};}
    const x=mem.find(y=>y.id===body.member);if(!x)throw fail(404,'Joueur introuvable dans cette ligue.');
    const old=await store.entry(x.id,ev.id,lid),data={...(old||{qual:[],rank:[],bonus:{}})};
    if(Array.isArray(body.qual)){const q=[...new Set(body.qual)].filter(id=>ev.by[id]);if(q.length!==ev.n)throw fail(400,'Choisis '+ev.n+' Miss différentes.');data.qual=q;}
    if(Array.isArray(body.second)){const ann=ev.results.qual;if(ann.length!==ev.n)throw fail(409,'Saisis d’abord les '+ev.n+' annoncées.');
     const sec=[...new Set(body.second)].filter(id=>ann.includes(id));if(sec.length!==ev.k)throw fail(400,'Choisis '+ev.k+' Miss différentes parmi les '+ev.n+' annoncées.');data.second=sec;}
    if(!Array.isArray(body.qual)&&!Array.isArray(body.second))throw fail(400,'Rien à enregistrer.');
    if(!await store.putEntry(x.id,ev.id,data,now,{phase:row.phase,lockAfter:-1},lid))throw fail(409,'Échec, réessaie.');
    await journal({id:x.id,league:lid,nick:x.nick,account:null},ev.id,data,now,'admin');
    return {status:200,data:{saved:true,nick:x.nick}};
   }
   if(action==='restore'){
    if(!isOwner(acc))throw fail(403,'Réservé à l’équipe de l’appli.');
    const fix=method==='POST'&&body.fix===true,out=[];let ok=0,diff=0,fixed=0,gone=0;
    for(const {value:s} of await store.metaList('snap:')){
     if(!s?.member||!s.data)continue;
     const m=await store.memberOf(s.account,s.league);if(!m||m.id!==s.member){gone++;continue;}
     const cur=await store.entry(s.member,s.event,s.league);
     if(cur&&eqp(part('pre',cur),part('pre',s.data))&&eqp(part('second',cur),part('second',s.data))){ok++;continue;}
     diff++;let st='diff';
     if(fix){const row=await store.event(s.league,s.event)||await store.event(GLOBAL,s.event);
      if(row&&await store.putEntry(s.member,s.event,s.data,now,{phase:row.phase,lockAfter:-1},s.league)){st='fixed';fixed++;}else st='failed';}
     out.push({nick:s.nick,league:s.league===GLOBAL?'Ligue générale':(await store.league(s.league))?.name||s.league,st,at:s.at});
    }
    return {status:200,data:{ok,diff,fixed,gone,list:out.slice(0,300)}};
   }
   // Équipe de l'appli : administrateurs ajoutés et liens de nouveau mot de passe.
   if(action==='admins'||action==='resets'||action==='resetlink'){
    if(!isOwner(acc))throw fail(403,'Réservé à l’équipe de l’appli.');
    const list=await loadAdmins();
    if(method==='GET'&&action==='admins'){const out=[];for(const x of list){const a=await store.accountByEmail(x.email);if(a&&a.id===x.id)out.push({email:a.email,first:a.first,last:a.last,nick:a.nick||''});}return {status:200,data:{admins:out,mail:!!opts.mail,main:isMain(acc)}};}
    if(method==='POST'&&action==='admins'){
     const email=normEmail(body.email);if(!email)throw fail(400,'Vérifie l’adresse e-mail.');
     const key=email.toLowerCase();
     if(body.remove===true){if(!isMain(acc))throw fail(403,'Seul l’administrateur principal peut retirer quelqu’un.');await store.setMeta('admins',list.filter(x=>x.email!==key));return {status:200,data:{removed:true}};}
     const a=await store.accountByEmail(key);
     if(!a)throw fail(404,'Aucun compte avec cet e-mail : envoie-lui d’abord l’invitation pour qu’elle crée son compte.');
     if(isMain(a)||list.some(x=>x.id===a.id))throw fail(409,'Cette personne est déjà administrateur.');
     if(list.length>=10)throw fail(400,'10 administrateurs au maximum.');
     await store.setMeta('admins',[...list.filter(x=>x.email!==key),{id:a.id,email:key}]);
     let mailed=false;if(opts.mail){try{mailed=await opts.mail(a.email,'Tu es administrateur de « Qui l’emporte ? »','Bonjour '+a.first+',\n\nTu es maintenant administrateur de « Qui l’emporte ? ». Connecte-toi avec ton compte : l’onglet 👑 Admin apparaît en bas de l’écran.\n'+base+'\n');}catch(e){console.error(e);}}
     return {status:200,data:{added:true,name:a.first+' '+a.last,mailed}};
    }
    if(method==='GET'&&action==='resets'){const q=((await store.getMeta('resetreq'))||[]).filter(x=>x&&now-x.at<7*DAY);const out=[];for(const x of q){const a=await store.accountByEmail(x.email);if(a)out.push({email:a.email,first:a.first,last:a.last,at:x.at});}return {status:200,data:{requests:out}};}
    if(method==='POST'&&action==='resetlink'){
     const a=await store.accountByEmail((normEmail(body.email)||'').toLowerCase());if(!a)throw fail(404,'Aucun compte avec cet e-mail.');
     const link=await resetLink(a,now);let mailed=false;
     if(opts.mail){try{mailed=await opts.mail(a.email,'Ton nouveau mot de passe · Qui l’emporte ?',resetMail(link));}catch(e){console.error(e);}}
     await queue(q=>q.filter(x=>x.email!==a.emailkey));
     return {status:200,data:{link,email:a.email,mailed,subject:'Ton nouveau mot de passe · Qui l’emporte ?',text:resetMail(link)}};
    }
   }
   // Liste des joueurs : réservée à l'équipe de l'appli (OWNER_EMAILS).
   if(method==='GET'&&action==='users'){
    if(!isOwner(acc))throw fail(403,'Réservé à l’équipe de l’appli.');
    const rows=await store.exportAccounts(),names=new Map();
    for(const r of rows)for(const id of r.ids||[])if(!isPub(id)&&!names.has(id)&&names.size<3000)names.set(id,null);
    for(const id of names.keys()){const l=await store.league(id);names.set(id,l?{name:l.name,bareme:l.bareme||'potes'}:null);}
    const leagues=[...names].filter(([,l])=>l).map(([id,l])=>({id,name:l.name,rule:l.bareme,players:rows.filter(r=>(r.ids||[]).includes(id)).length}));
    return {status:200,data:{now,leagues,users:rows.map(r=>{const own=(r.ids||[]).filter(id=>!isPub(id)&&names.get(id));return {email:r.email,first:r.first,last:r.last,nick:r.nick||'',optin:!!r.optin,created:Number(r.created),leagues:own.length,leagueNames:own.map(id=>names.get(id).name),pub:(r.ids||[]).some(isPub)};}).sort((a,b)=>b.created-a.created)}};
   }
   if(method==='GET'&&action==='me')return {status:200,data:{account:{email:acc.email,first:acc.first,last:acc.last,nick:acc.nick||'',optin:!!acc.optin,created:acc.created,owner:isOwner(acc)},leagues:await Promise.all((await store.leaguesOf(acc.id)).filter(l=>!isPub(l.id)).map(async l=>{const [p]=await store.posts(l.id,1);const mid=(await store.memberOf(acc.id,l.id))?.id,ms=await store.members(l.id),au=ms.find(x=>x.role==='admin'),lg=await store.league(l.id);return {...l,bareme:Object.hasOwn(BAR,lg?.bareme)?lg.bareme:'potes',author:au?.nick||'',players:ms.length,last:p?{at:Number(p.created),mine:p.member===mid,nick:p.member===mid?'':p.nick,body:String(p.body).slice(0,60)}:null};})),public:{id:GLOBAL,name:'Ligue générale',lockAt:Number((await store.event(GLOBAL,MF_GLOBAL.id))?.lockAt)||MF.lockAt,bareme:await (async()=>{const g=await store.league(GLOBAL);return Object.hasOwn(BAR,g?.bareme)?g.bareme:PUBRULE[GLOBAL];})()},publics:PUBLICS.filter(([,b])=>b==='potes').map(([id,b],i)=>({id,rule:i+1,bareme:id===GLOBAL?'potes':b,name:BAR[b].name})),pubs:(await store.leaguesOf(acc.id)).filter(l=>isPub(l.id)).map(l=>l.id),custom:!!opts.customEvents||isOwner(acc)}};
   if(method==='POST'&&action==='account'){
    const first=body.first===undefined?acc.first:clean(body.first,40),last=body.last===undefined?acc.last:clean(body.last,40);
    const nick=body.nick===undefined?acc.nick||null:clean(body.nick,24)||null;if(body.nick!==undefined&&(!nick||nick.length<2))throw fail(400,'Choisis un pseudo d’au moins 2 caractères.');
    if(!first||!last)throw fail(400,'Indique ton prénom et ton nom.');
    if(nick&&nick.length<2)throw fail(400,'Choisis un pseudo d’au moins 2 caractères.');
    await store.updateAccount(acc.id,{first,last,nick,optin:body.optin===undefined?acc.optin:body.optin===true?1:0});
    return {status:200,data:{saved:true}};
   }
   if(method==='DELETE'&&action==='account'){
    const pw=typeof body.password==='string'?body.password.slice(0,200):'';
    if(!same(await pbkdf(pw,acc.salt),acc.pwhash))throw fail(403,'Mot de passe incorrect.');
    // Une ligue ne reste jamais sans organisateur : le rôle passe au plus ancien membre.
    for(const l of await store.leaguesOf(acc.id))if(l.role==='admin')await store.promoteOldest(l.id,acc.id);
    await store.deleteAccount(acc.id);return {status:200,data:{removed:true}};
   }
   if(method==='POST'&&action==='create'){
    const name=clean(body.name,55);if(name.length<3)throw fail(400,'Donne un nom à ta ligue.');
    const league=uuid();
    // Les événements du catalogue (Miss France en tête) apparaissent d'office : la ligue démarre sans événement à elle.
    await globals(now);
    const bareme='potes';// Une seule règle : la Règle 1, en live.
    await store.createLeague({id:league,invite:hex(6).toUpperCase(),name,created:now,bareme,open:body.open===true},await join(acc,league,'admin'),[]);
    return {status:201,data:{league}};
   }
   // Annuaire des ligues : la ligue générale, les ligues ouvertes (rejoignables) et les privées (sur code).
   if(method==='GET'&&action==='leagues'){
    const all=await store.allLeagues(),mine=new Set((await store.leaguesOf(acc.id)).map(l=>l.id)),g=all.find(l=>l.id===GLOBAL);
    const gl=await store.league(GLOBAL);
    const list=all.filter(l=>!isPub(l.id)).slice(0,500).map(l=>({id:l.id,name:l.name,open:!!Number(l.open),players:Number(l.players)||0,rule:Object.hasOwn(BAR,l.bareme)?l.bareme:'potes',mine:mine.has(l.id),code:Number(l.open)?l.invite:null}));
    return {status:200,data:{general:{id:GLOBAL,name:'Ligue générale',players:Number(g?.players)||(await store.members(GLOBAL)).length,rule:Object.hasOwn(BAR,gl?.bareme)?gl.bareme:PUBRULE[GLOBAL],mine:mine.has(GLOBAL)},leagues:list}};
   }
   if(method==='POST'&&action==='join'){
    const code=typeof body.code==='string'?body.code.replace(/[\s-]/g,'').toUpperCase():'';
    if(!/^[A-F0-9]{12}$/.test(code))throw fail(400,'Vérifie le code d’invitation.');
    const l=await store.leagueByInvite(code);if(!l)throw fail(404,'Ligue introuvable.');
    const m=await join(acc,l.id,'player',LIMITS.members);
    return {status:m?201:200,data:{league:l.id}};
   }
   // Rattache à ce compte une place de ligue de l'ancienne version (jeton gardé sur l'appareil).
   if(method==='POST'&&action==='claim'){
    const t=typeof body.legacy==='string'&&/^[0-9a-f]{64}$/.test(body.legacy)?body.legacy:'';
    const old=t?await store.memberByToken(await hash(t)):null;
    if(!old||old.account||!await store.claimMember(old.id,acc.id,old.league))throw fail(409,'Cette place ne peut pas être rattachée.');
    return {status:200,data:{league:old.league}};
   }
   const m=await member(acc,body.league);
   // Chat : seulement les messages récents, pour un rafraîchissement rapide et léger.
   if(method==='GET'&&action==='chat'){
    const posts=await store.posts(m.league,60);
    return {status:200,data:{now,me:m.id,posts:posts.map(p=>({id:p.id,member:p.member,nick:p.nick,body:p.body,created:p.created})).reverse()}};
   }
   if(method==='GET'&&action==='state')return {status:200,data:await state(m,now,acc)};
   // Règle de la ligue : l'organisateur la change tant qu'aucun événement officiel n'a commencé.
   if(method==='POST'&&action==='rules'){
    if(m.league===GLOBAL){if(!isOwner(acc))throw fail(403,'Réservé à l’équipe de l’appli.');await store.ensureLeague?.({id:GLOBAL,invite:'CATALOGUE',name:'Ligue générale',created:0,bareme:'potes'});}else admin(m);
    if((isPub(m.league)&&m.league!==GLOBAL)||body.bareme!=='potes')throw fail(400,'Règle inconnue.');
    // L'équipe de l'appli garde la main à tout moment (correction pendant ou après le direct).
    if(!isOwner(acc)&&(await globals(now)).some(r=>r.phase!=='done'&&(r.phase!=='open'||Math.min(r.lockAt,r.ref===MF.id?MF.startAt:Infinity)<=now)))throw fail(409,'La soirée a commencé : la règle ne change plus.');
    await store.setBareme(m.league,body.bareme);return {status:200,data:{saved:true}};
   }
   if(method==='POST'&&action==='pick'){
    const kind=body.kind==='second'?'second':'pre';
    const {ev,row,data}=await savePick(m,body.event,kind,body.data,now);
    // La recopie se fait seulement dans mes ligues de la même règle (Règle 1 avec Règle 1, Express avec Express).
    // Option « mêmes choix dans toutes mes ligues » : on garde la trace (pour vérifier et rattraper plus tard) et on recopie.
    if(body.all===true&&row.league===GLOBAL){
     const key='allpick:'+acc.id+':'+ev.bareme,prev=await store.getMeta(key),base0=prev&&prev.ev===row.id?prev:{};
     const pd=part(kind,data);if(kind==='pre'&&!pd.rank.length&&Array.isArray(body.data?.rank)){const rk=[...new Set(body.data.rank)].filter(x=>pd.qual.includes(x));if(rk.length===5)pd.rank=rk;}
     const rec={...base0,ev:row.id,rule:ev.bareme,email:acc.emailkey,src:m.league,[kind]:pd,[kind+'At']:now,skip:Object.fromEntries(Object.entries(base0.skip||{}).filter(([k])=>!k.endsWith('|'+kind)))};
     await store.setMeta(key,rec);
     const r=await syncAll(acc,rec,now,'copy',kind);
     return {status:200,data:{saved:true,copied:r.filter(x=>x.st==='copied'||x.st==='ok').length,failed:r.filter(x=>x.st==='closed').map(x=>x.name),incomplete:r.filter(x=>x.st==='incomplete').map(x=>x.name)}};
    }
    // Prono changé dans une seule ligue, sans l'option : cette ligue garde ses choix (le rattrapage ne l'écrase pas).
    if(row.league===GLOBAL){const key='allpick:'+acc.id+':'+ev.bareme,prev=await store.getMeta(key);if(prev&&prev.ev===row.id&&!prev.skip?.[m.league+'|'+kind])await store.setMeta(key,{...prev,skip:{...prev.skip,[m.league+'|'+kind]:now}});}
    return {status:200,data:{saved:true}};
   }
   if(method==='POST'&&action==='vote'){
    const {ev}=await event(m,body.event);
    if(!ev.votes||!ev.votes.some(v=>v[0]===body.key))throw fail(400,'Vote inconnu.');
    if(!isLocked(ev,now)&&m.role!=='admin')throw fail(409,'Les votes ouvrent au début du direct.');
    const cur={...(await store.vote(m.id,ev.id,m.league)||{})};
    if(body.cand==='')delete cur[body.key];else if(ev.by[body.cand])cur[body.key]=body.cand;else throw fail(400,'Candidate inconnue.');
    await store.putVote(m.id,ev.id,cur,m.league);return {status:200,data:{saved:true}};
   }
   if(method==='POST'&&action==='event'){
    const lockAt=body.lockAt===undefined?undefined:Number(body.lockAt);
    if(lockAt!==undefined&&(!Number.isSafeInteger(lockAt)||lockAt<Date.parse('2020-01-01')))throw fail(400,'Date de clôture invalide.');
    const bareme=body.bareme;
    if(body.id){
     const {row,ev,global}=await event(m,body.id),next={...row};manage(m,acc,global);
     if(body.def!==undefined){if(row.ref)throw fail(400,'Cet événement du catalogue ne se modifie pas.');next.def=checkDef(body.def);}
     if(body.cfg!==undefined){
      if(!row.ref)throw fail(400,'Règle les tours dans la définition de l’événement.');
      const c=checkCfg(CATALOG[row.ref],body.cfg);
      if((c.n!==ev.n||c.k!==ev.k)&&(row.phase!=='open'||hasRes(ev)))throw fail(409,'Les tours ne se changent plus une fois la soirée commencée.');
      next.def=c;
     }
     if(bareme!==undefined&&bareme!==row.bareme&&!['potes','express'].includes(bareme))throw fail(400,'Règle inconnue.');if(bareme!==undefined)next.bareme=bareme;if(lockAt!==undefined)next.lockAt=lockAt;
     if(!resolve(next))throw fail(400,'Événement invalide.');
     next.rev=row.rev+1;if(!await store.putEvent(next,row.rev))throw fail(409,'L’événement a changé, recharge la ligue.');
     return {status:200,data:{saved:true,id:ev.id}};
    }
    const global=body.scope==='global'||isPub(m.league);manage(m,acc,global);
    // Pour l'instant, seule l'équipe de l'appli publie des événements ; les pronos perso arrivent bientôt.
    if(!global&&!opts.customEvents&&!isOwner(acc))throw fail(403,'Bientôt : tu pourras créer tes propres pronos. Pour l’instant, joue les événements officiels.');
    const where=global?GLOBAL:m.league,max=global?LIMITS.events*20:LIMITS.events;
    const rows=await store.events(where);if(rows.length>=max)throw fail(409,max+' événements maximum : supprime un ancien d’abord.');
    const ref=body.ref===MF.id&&!rows.some(r=>r.ref===MF.id)?MF.id:null;
    const row={id:(global?'g-':'')+uuid(),league:where,ref,def:ref?null:checkDef(body.def),bareme:bareme||'potes',lockAt:lockAt??(ref?MF.lockAt:now+7*864e5),phase:'open',results:{},rev:0,pos:Math.max(-1,...rows.map(r=>r.pos))+1,created:now};
    if(!resolve(row))throw fail(400,'Événement invalide.');
    await store.putEvent(row,null);return {status:201,data:{saved:true,id:row.id}};
   }
   if(method==='DELETE'&&action==='event'){
    const {row,ev,global}=await event(m,body.event);manage(m,acc,global);
    if(row.id===MF_GLOBAL.id)throw fail(400,'Miss France 2027 reste au catalogue.');
    await store.deleteEvent(row.league,ev.id);return {status:200,data:{removed:true}};
   }
   if(method==='POST'&&action==='results'){
    const {row,ev,global}=await event(m,body.event),phase=body.phase??row.phase;manage(m,acc,global);
    const results=checkResults(ev,body.results??row.results,phase);
    // Top 5 : 30 min à partir de l'annonce des 12 (ou réouverture par l'admin).
    results.secUntil=phase==='second'&&(row.phase!=='second'||body.reopen)?now+SEC_MIN*60e3:(Number(row.results?.secUntil)||0);
    if(Number(body.rev)!==row.rev)throw fail(409,'La régie a changé entre-temps : recharge avant de continuer.');
    if(!await store.putEvent({...row,phase,results,rev:row.rev+1},row.rev))throw fail(409,'La régie a changé entre-temps : recharge avant de continuer.');
    return {status:200,data:{saved:true,rev:row.rev+1}};
   }
   if(method==='POST'&&action==='kick'){
    // L'organisateur d'une ligue peut retirer un membre (ses pronos et messages partent avec lui).
    if(isPub(m.league))throw fail(400,'On ne retire personne de la ligue générale.');admin(m);
    const id=String(body.member||'');if(id===m.id)throw fail(400,'Tu ne peux pas te retirer toi-même.');
    const t=(await store.members(m.league)).find(x=>x.id===id);if(!t)throw fail(404,'Ce joueur n’est plus dans la ligue.');
    if(t.role==='admin')throw fail(403,'On ne retire pas l’organisateur.');
    await store.removeMember(m.league,id);return {status:200,data:{removed:true}};
   }
   if(method==='POST'&&action==='post'){
    const t=typeof body.message==='string'?body.message.trim().replace(/[\x00-\x08\x0b-\x1f\x7f]/g,''):'';
    if(!t||t.length>400)throw fail(400,'Ton message doit faire 1 à 400 caractères.');
    if(!await store.addPost({id:uuid(),league:m.league,member:m.id,body:t,created:now},1000,300))throw fail(429,'Doucement ! Attends une seconde avant le message suivant.');
    return {status:201,data:{sent:true}};
   }
   if(method==='DELETE'&&action==='post'){
    if(typeof body.id!=='string'||body.id.length>60)throw fail(400,'Message invalide.');
    if(!await store.removePost(body.id,m.league,m.id,m.role==='admin'||(isPub(m.league)&&isOwner(acc))))throw fail(404,'Message introuvable.');
    return {status:200,data:{removed:true}};
   }
   throw fail(404,'Action introuvable.');
  }catch(e){
   if(e.status)return {status:e.status,data:{error:e.message}};
   console.error(e);return {status:500,data:{error:'Le serveur n’a pas pu traiter la demande. Réessaie.'}};
  }
 };
}
