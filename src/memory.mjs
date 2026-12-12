// Stockage en mémoire, avec la même interface que le stockage D1 du serveur (api.mjs).
// Sert à l'essai local dans le navigateur et aux tests. Rien n'est conservé.
const copy=x=>x==null?x:JSON.parse(JSON.stringify(x));
export function memoryStore(){
 const L=new Map(),M=new Map(),EV=new Map(),EN=new Map(),VO=new Map(),PO=[],A=new Map(),SE=new Map();
 const META=new Map();
 return {
  async eventEntries(ev){return [...EN.values()].filter(e=>e.event===ev).map(e=>{const m=M.get(e.member);if(!m?.account)return null;const a=A.get(m.account)||{};return {data:copy(e.data),account:m.account,league:m.league,mnick:m.nick,bareme:L.get(m.league)?.bareme??null,nick:a.nick,first:a.first,last:a.last};}).filter(Boolean);},
  async metaList(p){return [...META.keys()].filter(k=>k.startsWith(p)).sort().map(k=>({key:k,value:copy(META.get(k))}));},
  async metaKeys(p){return [...META.keys()].filter(k=>k.startsWith(p));},
  async getMeta(k){return copy(META.get(k))??null;},
  async setMeta(k,v){if(v==null)META.delete(k);else META.set(k,copy(v));},
  async setPassword(id,pwhash,salt){const a=A.get(id);if(a)Object.assign(a,{pwhash,salt});for(const [h,x] of [...SE])if(x===id)SE.delete(h);},
  async league(id){return copy(L.get(id))??null;},
  async ensureLeague(l){if(!L.has(l.id))L.set(l.id,{...l});},
  async setBareme(id,b){const l=L.get(id);if(l)l.bareme=b;},
  async allLeagues(){return [...L.values()].map(l=>({...l,players:[...M.values()].filter(m=>m.league===l.id).length})).sort((a,b)=>b.created-a.created);},
  async leagueByInvite(code){return copy([...L.values()].find(l=>l.invite===code))??null;},
  async createLeague(l,admin,events){L.set(l.id,{...l});M.set(admin.id,{...admin});for(const e of events)EV.set(e.id,copy(e));},
  async addMember(m,max){const same=[...M.values()].filter(x=>x.league===m.league);if(same.length>=max||same.some(x=>x.nickkey===m.nickkey||(m.account&&x.account===m.account)))return false;M.set(m.id,{...m});return true;},
  async memberByToken(h){return copy([...M.values()].find(m=>m.tokenhash===h))??null;},
  async memberOf(account,league){const m=[...M.values()].find(x=>x.account===account&&x.league===league);return m?{id:m.id,league:m.league,nick:m.nick,role:m.role}:null;},
  async leaguesOf(account){return [...M.values()].filter(m=>m.account===account).sort((a,b)=>b.created-a.created).map(m=>({id:m.league,name:L.get(m.league)?.name,role:m.role,nick:m.nick}));},
  async claimMember(id,account,league){const m=M.get(id);if(!m||m.account||[...M.values()].some(x=>x.league===league&&x.account===account))return false;m.account=account;return true;},
  async createAccount(a){if([...A.values()].some(x=>x.emailkey===a.emailkey))return false;A.set(a.id,{...a});return true;},
  async accountByEmail(key){return copy([...A.values()].find(a=>a.emailkey===key))??null;},
  async accountBySession(h){const id=SE.get(h);return id?copy(A.get(id))??null:null;},
  async addSession(h,account){SE.set(h,account);},
  async deleteSession(h){SE.delete(h);},
  async promoteOldest(league,account){const l=[...M.values()].filter(m=>m.league===league&&m.account!==account).sort((a,b)=>a.created-b.created);if(l.length&&!l.some(m=>m.role==='admin'))l[0].role='admin';},
  async exportAccounts(){return [...A.values()].map(a=>{const ids=[...M.values()].filter(m=>m.account===a.id).map(m=>m.league);return {email:a.email,first:a.first,last:a.last,nick:a.nick||'',optin:a.optin,created:a.created,ids,leagues:ids.length};});},
  async updateAccount(id,x){const a=A.get(id);if(a)Object.assign(a,x);},
  async deleteAccount(id){
   const mine=new Set([...M.values()].filter(m=>m.account===id).map(m=>m.id));
   for(const k of [...EN.keys()])if(mine.has(k.split('|')[0]))EN.delete(k);for(const k of [...VO.keys()])if(mine.has(k.split('|')[0]))VO.delete(k);
   for(let i=PO.length-1;i>=0;i--)if(mine.has(PO[i].member))PO.splice(i,1);
   for(const m of mine)M.delete(m);for(const [h,a] of [...SE])if(a===id)SE.delete(h);A.delete(id);
  },
  async members(league){return [...M.values()].filter(m=>m.league===league).sort((a,b)=>a.created-b.created).map(({tokenhash,account,...m})=>copy(m));},
  async events(league){return [...EV.values()].filter(e=>e.league===league).map(copy);},
  async event(league,id){const e=EV.get(id);return e&&e.league===league?copy(e):null;},
  async putEvent(row,rev){const cur=EV.get(row.id);if(rev===null?!!cur:!cur||cur.rev!==rev)return false;EV.set(row.id,copy(row));return true;},
  async removeMember(league,id){const m=M.get(id);if(!m||m.league!==league)return false;M.delete(id);for(const k of [...EN.keys()])if(k.startsWith(id+'|'))EN.delete(k);for(const k of [...VO.keys()])if(k.startsWith(id+'|'))VO.delete(k);for(let i=PO.length-1;i>=0;i--)if(PO[i].member===id)PO.splice(i,1);return true;},
  async deleteEvent(league,id){const e=EV.get(id);if(!e||e.league!==league)return;EV.delete(id);for(const k of [...EN.keys()])if(k.endsWith('|'+id))EN.delete(k);for(const k of [...VO.keys()])if(k.endsWith('|'+id))VO.delete(k);},
  async entries(league){const ids=new Set([...M.values()].filter(m=>m.league===league).map(m=>m.id));return [...EN.values()].filter(e=>ids.has(e.member)&&EV.has(e.event)).map(copy);},
  async entry(member,event){return copy(EN.get(member+'|'+event)?.data)??null;},
  async putEntry(member,event,data,now,guard){
   const e=EV.get(event);if(!e||e.phase!==guard.phase||(guard.lockAfter!==undefined&&e.lockAt<=guard.lockAfter))return false;
   EN.set(member+'|'+event,{member,event,data:copy(data),updated:now});return true;},
  async votes(league){const ids=new Set([...M.values()].filter(m=>m.league===league).map(m=>m.id));return [...VO.values()].filter(v=>ids.has(v.member)&&EV.has(v.event)).map(copy);},
  async vote(member,event){return copy(VO.get(member+'|'+event)?.data)??null;},
  async putVote(member,event,data){VO.set(member+'|'+event,{member,event,data:copy(data)});},
  async posts(league,limit){return PO.filter(p=>p.league===league).sort((a,b)=>b.created-a.created).slice(0,limit).map(p=>({...p,nick:M.get(p.member)?.nick??'?'}));},
  async addPost(p,gap,keep){if(PO.some(x=>x.member===p.member&&x.created>p.created-gap))return false;PO.push({...p});
   const mine=PO.filter(x=>x.league===p.league).sort((a,b)=>b.created-a.created).slice(keep);for(const x of mine)PO.splice(PO.indexOf(x),1);return true;},
  async removePost(id,league,member,isAdmin){const i=PO.findIndex(p=>p.id===id&&p.league===league&&(isAdmin||p.member===member));if(i<0)return false;PO.splice(i,1);return true;}
 };
}
