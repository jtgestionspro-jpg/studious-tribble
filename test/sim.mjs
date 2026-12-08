// Simulation de 100 parties complètes, par l'API réelle (même code que le serveur, base SQLite en mémoire).
// Comptes, ligues, plusieurs ligues par joueur, pronos, chrono, chat, régie, annulations, conflits, suppressions.
// Usage : node test/sim.mjs [nombre de ligues] [graine]
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createAPI,sqlStore} from '../src/api.mjs';
import {kvStore,memoryKV} from '../src/kv.mjs';
import {resolve,score,maxPts,leaderboard,MF,CANDS} from '../src/game.mjs';

const LEAGUES=+(process.argv[2]||100),SEED=+(process.argv[3]||2027),KV=process.argv.includes('--kv');
let seed=SEED;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};
const pick=a=>a[Math.floor(rnd()*a.length)],chance=p=>rnd()<p,int=(a,b)=>a+Math.floor(rnd()*(b-a+1));
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};

// ---- Base et API ----
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON;');
for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
const bind=(q,a)=>{const s=sql.prepare(q);return {first:async()=>s.get(...a)??null,all:async()=>({results:s.all(...a)}),run:async()=>({meta:{changes:Number(s.run(...a).changes)}})};};
const DB={prepare(q){return {bind:(...args)=>bind(q,args)};},async batch(st){sql.exec('BEGIN');try{const out=[];for(const s of st)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
// --pg=URL : même simulation sur PostgreSQL (Supabase), base vidée au départ.
const PG=process.argv.find(a=>a.startsWith('--pg='))?.slice(5);let pgdb=null;
if(PG){const {pgDB}=await import('../src/pg.mjs');pgdb=pgDB(PG,{max:10});await pgdb.sql.unsafe('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');await pgdb.ready();}
let now=Date.parse('2026-12-08T10:00:00+01:00');const sharedKV=memoryKV(),storeFor=pgdb?()=>sqlStore(pgdb):KV?()=>kvStore(sharedKV):env=>sqlStore(env.DB);
const OWNER='joueur0@sim.test';
const api=createAPI(()=>now,storeFor),origin='https://jeu.example';
const stats={calls:0,byStatus:{},byAction:{}},problems=[];
const problem=(lg,msg)=>{problems.push('['+lg+'] '+msg);};
async function q(action,{token,body,method,league}={}){
 method=method??(body?'POST':'GET');
 const url=origin+'/api/'+action+(league&&method==='GET'?'?league='+league:'');
 const r=await api(new Request(url,{method,headers:{...(body?{'content-type':'application/json',origin}:{}),...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})}),{DB,CUSTOM_EVENTS:'1',OWNER_EMAILS:OWNER});
 const d=await r.json();stats.calls++;stats.byStatus[r.status]=(stats.byStatus[r.status]||0)+1;
 const k=method+' '+action+' '+r.status;stats.byAction[k]=(stats.byAction[k]||0)+1;
 if(r.status>=500)problems.push('Erreur serveur '+r.status+' sur '+method+' '+action+' : '+d.error);
 return {status:r.status,...d};
}
const expect=(lg,r,codes,what)=>{if(!codes.includes(r.status))problem(lg,what+' : attendu '+codes.join('/')+', reçu '+r.status+' ('+(r.error||'')+')');return r;};

// ---- Joueurs : un réservoir de comptes, chacun peut jouer dans plusieurs ligues ----
const FIRST=['Camille','Lou','Sam','Inès','Hugo','Léa','Nora','Jules','Emma','Adam','Chloé','Yanis','Zoé','Malik','Jade','Tom','Rose','Noah','Lina','Enzo'];
const pool=[];
async function account(){
 const i=pool.length,first=pick(FIRST),body={email:'joueur'+i+'@sim.test',first,last:pick(['Martin','Bernard','Dubois','Petit','Robert','Durand']),password:'motdepasse-'+i,terms:true,optin:chance(.4)};
 const r=await q('signup',{body});if(r.status!==201){problem('comptes','inscription refusée : '+r.error);return null;}
 const a={...body,token:r.token,leagues:new Set(),deleted:false};pool.push(a);return a;
}
for(let i=0;i<300;i++)await account();
// Quelques connexions depuis un 2e appareil.
for(const a of pool.slice(0,30)){const r=await q('login',{body:{email:a.email.toUpperCase(),password:a.password}});if(r.status!==200)problem('comptes','connexion 2e appareil refusée');else a.token2=r.token;}

const MSGS=['Allez la Normandie 👑','Mon podium est parfait','Vous allez pleurer 😂','Qui a pris la Corse ?','Je change tout !','Trop stressé','🔥🔥🔥','Bonne chance à tous','Le jury est fou','On se refait ça l’an prochain'];
const report=[];

async function playLeague(L){
 const lg='ligue '+(L+1);
 now=Date.parse('2026-12-08T10:00:00+01:00')+L*60e3;
 // --- Création ---
 const admin=pick(pool.filter(a=>!a.deleted));
 const c=expect(lg,await q('create',{token:admin.token,body:{name:'Ligue simulée '+(L+1)}}),[201],'création de ligue');if(!c.league)return;
 const league=c.league;admin.leagues.add(league);
 const st0=await q('state',{token:admin.token,league});const inv=st0.league.invite;
 if(!st0.events.some(e=>e.global&&e.ref===MF.id))problem(lg,'Miss France du catalogue absent de la ligue');
 // --- Le concours privé de la ligue : barème, tours, chrono ---
 const bareme=pick(['potes','potes','potes','express','escalier']);
 let n=12,k=5;if(chance(.4)){n=int(5,20);k=int(1,Math.min(n-1,10));}
 const lockAt=now+int(2,8)*36e5,cands=CANDS.map(c=>[c[0],c[1],c[2],'']);
 if(chance(.15))expect(lg,await q('event',{token:admin.token,body:{league,def:{name:'Concours',format:'sel',n:5,k:5,cands},lockAt}}),[400],'tours invalides refusés');
 if(chance(.1)&&admin!==pool[0])expect(lg,await q('event',{token:admin.token,body:{league,id:st0.events[0].id,bareme:'express'}}),[403],'catalogue interdit à une ligue');
 const ce=expect(lg,await q('event',{token:admin.token,body:{league,def:{name:'Concours de la ligue '+(L+1),format:'sel',n,k,second:true,cands},lockAt,bareme}}),[201],'concours privé');
 const mfId=ce.id;if(!mfId)return;
 let qId=null;
 if(chance(.35)){
  const def={name:'Match '+(L+1),format:'q',qs:[{id:'gagne',t:'Qui gagne ?',pts:3,o:[['a','Équipe A'],['b','Équipe B'],['n','Match nul']]},{id:'buts',t:'Plus de 2 buts ?',pts:2,o:[['o','Oui'],['x','Non']]}]};
  const r=expect(lg,await q('event',{token:admin.token,body:{league,def,lockAt:lockAt+36e5}}),[201],'événement questions');qId=r.id;
 }
 // --- Joueurs ---
 const size=pick([1,2,3,5,8,12,20,35,49,55]);
 const members=[admin];
 for(const a of shuffle(pool.filter(x=>!x.deleted&&x!==admin)).slice(0,size)){
  const r=await q('join',{token:a.token,body:{code:inv}});
  if(r.status===201){members.push(a);a.leagues.add(league);}
  else if(r.status===409&&members.length>=50){/* ligue complète : attendu */}
  else problem(lg,'adhésion inattendue '+r.status+' '+r.error);
 }
 if(size>=49&&members.length!==50)problem(lg,'la ligue devrait plafonner à 50 joueurs, elle en a '+members.length);
 if(chance(.2))expect(lg,await q('join',{token:members[members.length-1].token,body:{code:inv}}),[200],'double adhésion sans doublon');
 if(chance(.1))expect(lg,await q('join',{token:admin.token,body:{code:'ZZZZZZZZZZZZ'}}),[400,404],'code invalide');
 // --- Pronos avant le chrono ---
 let ev=resolve((await q('state',{token:admin.token,league})).events.find(e=>e.id===mfId));
 if(ev.n!==n||ev.k!==k)problem(lg,'tours non appliqués');
 const ids=ev.cands.map(x=>x[0]);
 for(const m of members){
  if(chance(.12))continue; // ne joue pas
  if(chance(.1))expect(lg,await q('pick',{token:m.token,body:{league,event:mfId,kind:'pre',data:{qual:ids.slice(0,Math.max(0,n-1))}}}),[400],'prono incomplet refusé');
  const qual=shuffle(ids).slice(0,n),rank=ev.pre?shuffle(qual).slice(0,k):[];
  const bonus=Object.fromEntries(ev.bonus.map(([key])=>[key,pick(ids)]));
  expect(lg,await q('pick',{token:chance(.2)&&m.token2?m.token2:m.token,body:{league,event:mfId,kind:'pre',data:{qual,rank,bonus}}}),[200],'prono');
  if(chance(.3)){now=Math.min(now+int(1,30)*60e3/members.length,lockAt-60e3);const q2=shuffle(ids).slice(0,n);expect(lg,await q('pick',{token:m.token,body:{league,event:mfId,kind:'pre',data:{qual:q2,rank:ev.pre?shuffle(q2).slice(0,k):[],bonus}}}),[200,409],'changement d’avis');}
  if(qId)expect(lg,await q('pick',{token:m.token,body:{league,event:qId,kind:'pre',data:{ans:{gagne:pick(['a','b','n']),buts:pick(['o','x'])}}}}),[200,409],'prono questions');
 }
 // --- Chat ---
 for(let i=0;i<int(0,25);i++){
  const m=pick(members);now+=int(0,4)*1000;
  const body=chance(.05)?'x'.repeat(401):pick(MSGS);
  const r=await q('post',{token:m.token,body:{league,message:body}});
  if(body.length>400){if(r.status!==400)problem(lg,'message trop long accepté');}
  else if(![201,429].includes(r.status))problem(lg,'message refusé '+r.status);
 }
 let posts=(await q('state',{token:admin.token,league})).posts;
 if(posts.length&&chance(.5)){const p=pick(posts);const author=members.find(x=>x.leagues.has(league)&&x!==admin);
  if(author)expect(lg,await q('post',{method:'DELETE',token:author.token,body:{league,id:p.id}}),[200,404],'retrait par un joueur');
  expect(lg,await q('post',{method:'DELETE',token:admin.token,body:{league,id:posts[0].id}}),[200,404],'retrait par l’organisateur');}
 // Un joueur supprime son compte en pleine partie.
 if(chance(.1)&&members.length>2){const g=members.find(x=>x!==admin&&!x.deleted&&x!==pool[0]);if(g){expect(lg,await q('account',{method:'DELETE',token:g.token,body:{password:g.password}}),[200],'suppression de compte');g.deleted=true;members.splice(members.indexOf(g),1);}}
 // L'organisateur supprime son compte en pleine partie : le plus ancien membre reprend la régie.
 let boss=admin;
 if(chance(.06)&&members.length>2&&admin!==pool[0]){
  expect(lg,await q('account',{method:'DELETE',token:admin.token,body:{password:admin.password}}),[200],'suppression du compte organisateur');admin.deleted=true;members.splice(members.indexOf(admin),1);
  boss=null;for(const m of members){const s=await q('state',{token:m.token,league});if(s.me?.role==='admin'){boss=m;break;}}
  if(!boss){problem(lg,'ligue sans organisateur après suppression');return;}
  report.handover=(report.handover||0)+1;
 }
 const admin2=boss;
 // Un non-membre essaie d'entrer.
 const outsider=pool.find(x=>!x.deleted&&!x.leagues.has(league));if(outsider)expect(lg,await q('state',{token:outsider.token,league}),[403],'accès d’un non-membre');
 // --- Chrono : prolongé pendant le direct, puis fin des choix ---
 if(chance(.3))expect(lg,await q('event',{token:admin2.token,body:{league,id:mfId,lockAt:lockAt+5*60e3}}),[200],'chrono +5 min');
 ev=resolve((await q('state',{token:admin2.token,league})).events.find(e=>e.id===mfId));
 now=ev.lockAt+1000;
 expect(lg,await q('pick',{token:pick(members).token,body:{league,event:mfId,kind:'pre',data:{qual:ids.slice(0,n)}}}),[409],'prono après le chrono refusé');
 // --- Régie : comme la télécommande, nom par nom ---
 const official=shuffle(ids).slice(0,n),fin=shuffle(official).slice(0,k),finalRank=shuffle(fin);
 let R={qual:[],fin:[],rank:Array(k).fill(''),bonus:{},secDone:false},phase='open';
 const write=async(next,ph,what)=>{
  const s=resolve((await q('state',{token:admin2.token,league})).events.find(e=>e.id===mfId));
  // Une fois sur 15, un 2e appareil de l'organisateur envoie une révision périmée.
  if(chance(.06))expect(lg,await q('results',{token:admin2.token,body:{league,event:mfId,results:next,phase:ph,rev:s.rev-1}}),[409],'révision périmée refusée');
  const r=expect(lg,await q('results',{token:admin2.token,body:{league,event:mfId,results:next,phase:ph,rev:s.rev}}),[200],what);
  if(r.status===200){R=next;phase=ph;}
 };
 for(const id of official){
  const next={...R,qual:[...R.qual,id],bonus:{...R.bonus,first:R.qual[0]||id}};let ph=phase==='open'?'show':phase;
  if(next.qual.length===n){next.bonus.last=id;if(ev.second)ph='second';}
  await write(next,ph,'annonce qualifié');
  if(chance(.04)&&R.qual.length<n){await write({...R,qual:R.qual.slice(0,-1)},phase,'annulation');await write({...R,qual:[...R.qual,id]},phase,'re-saisie');}
 }
 if(ev.second){
  for(const m of members){if(chance(.15))continue;const sec=shuffle(official).slice(0,k);
   expect(lg,await q('pick',{token:m.token,body:{league,event:mfId,kind:'second',data:{second:sec}}}),[200],'étape 2');}
  expect(lg,await q('pick',{token:admin2.token,body:{league,event:mfId,kind:'second',data:{second:official.slice(0,Math.max(0,k-1))}}}),[400,200],'étape 2 incomplète');
 }
 for(const id of fin){await write({...R,fin:[...R.fin,id],secDone:true},'show2','finaliste');}
 if(ev.second)expect(lg,await q('pick',{token:pick(members).token,body:{league,event:mfId,kind:'second',data:{second:fin}}}),[409],'étape 2 fermée');
 for(let i=k-1;i>=0;i--){const rank=[...R.rank];rank[i]=finalRank[i];await write({...R,rank},i===0?'done':'show2',i===0?'couronne':'place '+(i+1));}
 if(bareme==='escalier'){await write({...R,bonus:{...R.bonus,culture:pick(official)}},'done','bonus culture');}
 if(qId){now+=36e5*2;const qs=resolve((await q('state',{token:admin2.token,league})).events.find(e=>e.id===qId));
  expect(lg,await q('results',{token:admin2.token,body:{league,event:qId,results:{ans:{gagne:pick(['a','b','n']),buts:pick(['o','x'])}},phase:'done',rev:qs.rev}}),[200],'résultats questions');}
 // Vote de la soirée.

 // --- Vérifications de fin de partie ---
 const views=[];for(const m of [admin2,...shuffle(members).slice(0,3)])views.push(await q('state',{token:m.token,league}));
 const S=views[0];const row=S.events.find(e=>e.id===mfId);const fev=resolve(row);
 if(fev.phase!=='done')problem(lg,'la partie ne s’est pas terminée (étape '+fev.phase+')');
 if(fev.results.rank.filter(Boolean).length!==k)problem(lg,'classement final incomplet');
 const board=S.boards[mfId],mx=maxPts(fev);
 // Recalcul indépendant depuis la base.
 const st=storeFor({DB}),ent=(await st.entries(league)).filter(e=>e.event===mfId);
 const memRows=await st.members(league);
 const recomputed=leaderboard(fev,memRows.map(m=>({id:m.id,nick:m.nick,data:ent.find(e=>e.member===m.id)?.data??null})));
 for(const r of board){
  const x=recomputed.find(y=>y.id===r.id);if(!x||x.pts!==r.pts)problem(lg,'points différents au recalcul pour '+r.nick);
  if(r.pts>mx||r.pts<0)problem(lg,r.nick+' a '+r.pts+' pts pour un maximum de '+mx);
  if(r.data===null&&r.ready)problem(lg,'prono de '+r.nick+' toujours caché après la clôture');
 }
 for(let i=1;i<board.length;i++)if(board[i].ready&&board[i-1].ready&&board[i].pts>board[i-1].pts)problem(lg,'classement mal trié');
 for(const v of views.slice(1))if(JSON.stringify(v.boards[mfId].map(r=>[r.id,r.pts,r.rank]))!==JSON.stringify(board.map(r=>[r.id,r.pts,r.rank])))problem(lg,'les joueurs ne voient pas le même classement');
 if(board.length!==memRows.length)problem(lg,'classement : '+board.length+' lignes pour '+memRows.length+' membres');
 // Un prono parfait vaut le maximum.
 const perfect=bareme==='potes'?{qual:official,second:finalRank}:{qual:official,rank:finalRank,second:finalRank,bonus:R.bonus};
 const sp=score(fev,perfect).pts;if(bareme!=='escalier'&&sp!==mx)problem(lg,'prono parfait = '+sp+' pts au lieu de '+mx);
 const totalSeason=S.season.rows.reduce((a,r)=>a+r.pts,0),totalEvents=Object.values(S.boards).flat().reduce((a,r)=>a+(r.ready?r.pts:0),0);
 if(totalSeason!==totalEvents)problem(lg,'saison '+totalSeason+' pts ≠ somme des événements '+totalEvents);
 posts=S.posts;
 leaguesForGlobal.push({league,members:[...members]});
 report.push({lg,bareme,n,k,players:memRows.length,played:board.filter(r=>r.ready).length,max:mx,top:board[0]?.pts??0,winner:board[0]?.nick,posts:posts.length,events:S.events.length});
}

const leaguesForGlobal=[];
const t0=Date.now();
for(let L=0;L<LEAGUES;L++){try{await playLeague(L);}catch(e){problem('ligue '+(L+1),'plantage du simulateur : '+e.stack);}}
// ---- Miss France du catalogue : toutes les ligues jouent, le site saisit les résultats une seule fois ----
{
 const lg='catalogue';const owner=pool[0];
 now=Date.parse('2026-12-12T18:00:00+01:00');
 const live=leaguesForGlobal.map(x=>({...x,members:x.members.filter(m=>!m.deleted)})).filter(x=>x.members.length);
 const st=await q('state',{token:live[0].members[0].token,league:live[0].league});const g=st.events.find(e=>e.global&&e.ref===MF.id);
 if(!g)problem(lg,'Miss France introuvable');else{
  const ev=resolve(g),ids=ev.cands.map(c=>c[0]);let plays=0;
  for(const x of live)for(const m of x.members){if(chance(.2))continue;plays++;
   expect(lg,await q('pick',{token:m.token,body:{league:x.league,event:g.id,kind:'pre',data:{qual:shuffle(ids).slice(0,12)}}}),[200],'prono Miss France');}
  if(!owner.leagues.size){const c=await q('create',{token:owner.token,body:{name:'Ligue du Club'}});owner.leagues.add(c.league);}
  const oL=[...owner.leagues][0];
  const other=live.find(x=>x.members.some(m=>m!==owner));const om=other.members.find(m=>m!==owner);
  expect(lg,await q('results',{token:om.token,body:{league:other.league,event:g.id,results:{qual:ids.slice(0,12)},phase:'second',rev:0}}),[403],'régie du catalogue interdite aux autres');
  now=ev.lockAt+1000;
  const official=shuffle(ids).slice(0,12),fin=shuffle(official).slice(0,5);let rev=(await q('state',{token:owner.token,league:oL})).events.find(e=>e.id===g.id).rev;
  const w=async(r,ph)=>{const x=expect(lg,await q('results',{token:owner.token,body:{league:oL,event:g.id,results:r,phase:ph,rev}}),[200],'régie du site');if(x.status===200)rev=x.rev;};
  await w({qual:official},'second');
  for(const x of live)for(const m of x.members){if(chance(.3))continue;await q('pick',{token:m.token,body:{league:x.league,event:g.id,kind:'second',data:{second:shuffle(official).slice(0,5)}}});}
  await w({qual:official,fin,rank:[],secDone:true},'show2');await w({qual:official,fin,rank:fin,secDone:true},'done');
  let checked=0;
  for(const x of live.slice(0,40)){const v=x.members[0];const s=await q('state',{token:v.token,league:x.league});const ge=resolve(s.events.find(e=>e.id===g.id));
   if(ge.phase!=='done')problem(lg,'Miss France pas terminé dans une ligue');
   const stt=storeFor({DB}),ent=(await stt.entries(x.league)).filter(e=>e.event===g.id),mem=await stt.members(x.league);
   const rc=leaderboard(ge,mem.map(m=>({id:m.id,nick:m.nick,data:ent.find(e=>e.member===m.id)?.data??null})));
   for(const r of s.boards[g.id]){if(rc.find(y=>y.id===r.id)?.pts!==r.pts)problem(lg,'points Miss France faux dans une ligue');if(r.pts>48)problem(lg,'plus de 48 pts');}
   checked++;}
  console.log('Miss France du catalogue : '+plays+' pronos dans '+live.length+' ligues, résultats saisis une fois, '+checked+' ligues vérifiées.');
 }
}
// Plusieurs ligues par joueur.
const multi=pool.filter(a=>a.leagues.size>1&&!a.deleted);
for(const a of multi.slice(0,20)){const me=await q('me',{token:a.token});if(me.leagues.length!==a.leagues.size)problem('comptes',a.email+' voit '+me.leagues.length+' ligues au lieu de '+a.leagues.size);}
// Données : export du site.
const exp=await api(new Request(origin+'/api/owner/accounts',{headers:{authorization:'Bearer '+'k'.repeat(32)}}),{DB,OWNER_KEY:'k'.repeat(32)});
const csv=await exp.text();if(exp.status!==200||csv.split('\r\n').length-1!==pool.filter(a=>!a.deleted).length)problem('export','export CSV incohérent ('+exp.status+')');
const bad=await api(new Request(origin+'/api/owner/accounts',{headers:{authorization:'Bearer mauvaise-cle-mauvaise-cle!!'}}),{DB,OWNER_KEY:'k'.repeat(32)});if(bad.status!==401)problem('export','export ouvert avec une mauvaise clé');

const by=f=>{const o={};for(const r of report){const k=f(r);o[k]=(o[k]||0)+1;}return o;};
console.log('=== Simulation ('+(KV?'stockage Netlify Blobs simulé':'base SQL D1')+') : '+report.length+'/'+LEAGUES+' parties terminées en '+((Date.now()-t0)/1000).toFixed(1)+' s (graine '+SEED+') ===');
console.log('Barèmes :',by(r=>r.bareme));
console.log('Tours :',by(r=>r.n+'/'+r.k));
console.log('Joueurs par ligue : min',Math.min(...report.map(r=>r.players)),'max',Math.max(...report.map(r=>r.players)),'total',report.reduce((a,r)=>a+r.players,0));
console.log('Passations d’organisateur :',report.handover||0);
console.log('Comptes :',pool.length,'· dans plusieurs ligues :',multi.length,'· supprimés :',pool.filter(a=>a.deleted).length);
console.log('Messages restants dans les chats :',report.reduce((a,r)=>a+r.posts,0));
console.log('Appels API :',stats.calls,'· statuts :',JSON.stringify(stats.byStatus));
console.log('Meilleur score / maximum (5 premières) :',report.slice(0,5).map(r=>r.top+'/'+r.max+' ('+r.bareme+')').join(', '));
{const kinds={};for(const p of problems){const k=p.replace(/^\[[^\]]*\] /,'').replace(/ pour .*/,'');kinds[k]=(kinds[k]||0)+1;}
 if(!problems.length)console.log('Aucun problème détecté.');
 else{console.log('PROBLÈMES ('+problems.length+') par type :',kinds);console.log('Exemples :\n - '+problems.slice(0,8).join('\n - '));}}
process.exitCode=problems.length?1:0;
if(pgdb)await pgdb.end();
