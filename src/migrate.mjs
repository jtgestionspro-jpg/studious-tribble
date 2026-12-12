// Reprise des données Netlify Blobs (kv.mjs) vers la base SQL (Supabase).
// Idempotente : chaque ligne existante est ignorée, on peut la relancer sans risque.
const J=x=>JSON.stringify(x);
export async function kvToSql(kv,db){
 const st=(q,...v)=>db.prepare(q).bind(...v);
 const n={accounts:0,sessions:0,leagues:0,members:0,events:0,entries:0,votes:0,posts:0};
 const accounts=new Set();
 for(const k of await kv.list('A/')){
  const a=(await kv.get(k))?.data;if(!a?.id)continue;accounts.add(a.id);
  await st('INSERT OR IGNORE INTO accounts(id,email,emailkey,first,last,pwhash,salt,optin,terms_at,created,nick) VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.id,a.email,a.emailkey,a.first,a.last,a.pwhash,a.salt,a.optin?1:0,a.terms_at??a.created,a.created,a.nick||null).run();n.accounts++;
 }
 for(const k of await kv.list('S/')){
  const s=(await kv.get(k))?.data;if(!s||!accounts.has(s.account))continue;
  await st('INSERT OR IGNORE INTO sessions(tokenhash,account,created) VALUES(?,?,?)',k.slice(2),s.account,s.created??0).run();n.sessions++;
 }
 // Le catalogue d'abord : les pronos des ligues visent ses événements.
 const keys=(await kv.list('L/')).sort((a,b)=>(b==='L/__global__')-(a==='L/__global__'));
 const docs=[];for(const k of keys){const d=(await kv.get(k))?.data;if(d?.league)docs.push(d);}
 for(const d of docs){
  const l=d.league,id=k2id(l,d);
  const list=[st('INSERT OR IGNORE INTO leagues(id,invite,name,created,close12,close5,bareme,open) VALUES(?,?,?,?,0,0,?,?)',id,l.invite||(id==='__global__'?'CATALOGUE':id),l.name||'',l.created||0,l.bareme??null,l.open?1:0)];
  for(const m of d.members)if(!m.account||accounts.has(m.account))list.push(st('INSERT OR IGNORE INTO members(id,league,account,tokenhash,nick,nickkey,role,created) VALUES(?,?,?,?,?,?,?,?)',m.id,id,m.account??null,m.tokenhash||'acct:'+m.id,m.nick,m.nickkey,m.role,m.created));
  for(const e of d.events)list.push(st('INSERT OR IGNORE INTO league_events(id,league,ref,def,bareme,lock_at,phase,results,rev,pos,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',e.id,id,e.ref??null,e.def?J(e.def):null,e.bareme||'potes',e.lockAt,e.phase,J(e.results||{}),e.rev||0,e.pos||0,e.created||0));
  await db.batch(list);n.leagues++;n.members+=d.members.length;n.events+=d.events.length;
 }
 // Pronos, votes et messages une fois toutes les ligues et tous les événements en place.
 for(const d of docs){
  const id=k2id(d.league,d),mem=new Set(d.members.filter(m=>!m.account||accounts.has(m.account)).map(m=>m.id)),list=[];
  for(const [k,v] of Object.entries(d.entries||{})){const [m,e]=k.split('|');if(mem.has(m)){list.push(st('INSERT OR IGNORE INTO entries(member,event,data,updated) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM league_events WHERE id=?)',m,e,J(v.data),v.updated||0,e));n.entries++;}}
  for(const [k,v] of Object.entries(d.votes||{})){const [m,e]=k.split('|');if(mem.has(m)){list.push(st('INSERT OR IGNORE INTO votes(member,event,data) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM league_events WHERE id=?)',m,e,J(v),e));n.votes++;}}
  for(const p of d.posts||[])if(mem.has(p.member)){list.push(st('INSERT OR IGNORE INTO posts(id,league,member,body,created) VALUES(?,?,?,?,?)',p.id,id,p.member,p.body,p.created));n.posts++;}
  if(list.length)await db.batch(list);
 }
 return n;
}
const k2id=(l,d)=>l.id||d.league.id;
