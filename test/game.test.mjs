import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {MF,CANDS,resolve,score,maxPts,leaderboard,checkDef} from '../src/game.mjs';
import {createAPI} from '../src/api.mjs';
import {createCore,GLOBAL} from '../src/core.mjs';
import {memoryStore} from '../src/memory.mjs';
import {kvStore,memoryKV} from '../src/kv.mjs';
import worker from '../dist/server/index.js';
const ids=CANDS.map(x=>x[0]);
const mf=(bareme,results={},phase='done')=>resolve({id:'e',ref:'mf2027',bareme,lockAt:MF.lockAt,phase,results});
const official={qual:ids.slice(0,12),fin:ids.slice(0,5),rank:ids.slice(0,5),bonus:{}};

test('31 candidates, sans doublon, avec leur fiche',()=>{assert.equal(ids.length,31);assert.equal(new Set(ids).size,31);assert.ok(CANDS.every(c=>c[3].length>10));});
test('barème des potes : 48 points pour un prono parfait, détail par étape',()=>{
 const ev=mf('potes',official);assert.equal(maxPts(ev),48);
 assert.equal(score(ev,{qual:ids.slice(0,12),second:ids.slice(0,5)}).pts,48);
 // 8 demi-finalistes, 2 finalistes hors liste de départ (1 pt), une place exacte (Miss France), fidélité 3.
 const p={qual:[...ids.slice(2,10),...ids.slice(20,24)],second:[ids[0],ids[2],ids[1],ids[3],ids[4]]};
 const s=score(ev,p);
 assert.deepEqual(s.parts.map(x=>x[1]),[8,1+1+2+2+2,10+2+1,3]);
 assert.equal(s.pts,8+8+13+3);
});
test('barème express (37) et escalier (108)',()=>{
 assert.equal(maxPts(mf('express')),37);assert.equal(score(mf('express',official),{qual:ids.slice(0,12),rank:ids.slice(0,5)}).pts,37);
 assert.equal(maxPts(mf('escalier')),108);
});
test('ex æquo si tous les critères sont identiques',()=>{
 const ev=mf('potes',official),data={qual:ids.slice(0,12),second:ids.slice(0,5)};
 assert.deepEqual(leaderboard(ev,[{id:'a',nick:'A',data},{id:'b',nick:'B',data},{id:'c',nick:'C',data:null}]).map(x=>x.rank),[1,1,3]);
});
test('événement personnalisé : validation des définitions',()=>{
 assert.throws(()=>checkDef({name:'Concours',format:'sel',n:5,k:3,cands:[['a','','A'],['b','','B']]}),/3 participants/);
 const q=checkDef({name:'Match',format:'q',qs:[{id:'gagne',t:'Qui gagne ?',pts:3,o:[['a','Lyon'],['b','Paris']]},{id:'vide',t:'Sans réponses',o:[['a','Oui']]}]});
 assert.equal(q.qs.length,1);
 assert.throws(()=>checkDef({name:'<b>',format:'autre'}),/inconnu/);
});

function sqlFixture(t,owners='capitaine1@exemple.fr'){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec('PRAGMA foreign_keys=ON;');
 for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
 const bind=(q,a)=>{const s=sql.prepare(q);return {first:async()=>s.get(...a)??null,all:async()=>({results:s.all(...a)}),run:async()=>({meta:{changes:Number(s.run(...a).changes)}})};};
 const DB={prepare(q){return {bind:(...args)=>bind(q,args)};},async batch(st){sql.exec('BEGIN');try{const out=[];for(const s of st)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 let now=Date.parse('2026-12-09T09:00:00+01:00');const api=createAPI(()=>now),origin='https://jeu.example';
 async function q(action,opts={}){
  const method=opts.method??(opts.body?'POST':'GET');
  const url=origin+'/api/'+action+(opts.league?'?league='+opts.league:'');
  const r=await api(new Request(url,{method,headers:{...(opts.body?{'content-type':'application/json',origin:opts.origin??origin}:{}),...(opts.token?{authorization:'Bearer '+opts.token}:{})},...(opts.body?{body:JSON.stringify(opts.body)}:{})}),{DB,OWNER_EMAILS:owners,CUSTOM_EVENTS:'1'});
  return {status:r.status,...await r.json()};
 }
 let n=0;
 // Crée un compte puis, au choix, une ligue (name) ou rejoint une ligue (code). Renvoie {token, league}.
 async function player(first,{name,code}={}){
  const s=await q('signup',{body:{email:first.toLowerCase()+(++n)+'@exemple.fr',first,last:'Test',password:'motdepasse-'+n,terms:true}});
  assert.equal(s.status,201,s.error);
  const l=name?await q('create',{token:s.token,body:{name}}):code?await q('join',{token:s.token,body:{code}}):{};
  const me={token:s.token,league:l.league,status:l.status};
  me.q=(action,opts={})=>q(action,{...opts,token:me.token,...(opts.body?{body:{league:me.league,...opts.body}}:{league:me.league})});
  return me;
 }
 return {q,player,clock:x=>now=x,sql};
}
test('API D1 : ligue, invitation, 3 étapes du prono des potes, secret puis révélation, salon privé',async t=>{
 const {q,player,clock}=sqlFixture(t);
 const a=await player('Capitaine',{name:'Salon Test'});assert.equal(a.status,201);
 let sa=await a.q('state');assert.equal(sa.me.role,'admin');assert.equal(sa.me.nick,'Capitaine T.');assert.match(sa.league.invite,/^[A-F0-9]{12}$/);
 const ev=sa.events[0];assert.equal(ev.ref,'mf2027');assert.equal(ev.bareme,'potes');
 const g=await player('Camille',{code:sa.league.invite});assert.equal(g.status,201);
 assert.equal((await q('join',{token:g.token,body:{code:sa.league.invite}})).status,200,'rejoindre deux fois ne crée pas de doublon');
 const homonyme=await player('Camille',{code:sa.league.invite});
 assert.equal((await homonyme.q('state')).me.nick,'Camille T. 2','homonyme numéroté');
 assert.equal((await q('state',{league:a.league})).status,401);
 assert.equal((await q('state',{token:g.token})).status,403,'ligue obligatoire');
 // Étape 1
 assert.equal((await g.q('pick',{body:{event:ev.id,kind:'pre',data:{qual:ids.slice(0,11)}}})).status,400);
 assert.equal((await g.q('pick',{body:{event:ev.id,kind:'pre',data:{qual:ids.slice(0,12)}}})).status,200);
 assert.equal((await a.q('pick',{body:{event:ev.id,kind:'pre',data:{qual:ids.slice(5,17)}}})).status,200);
 sa=await a.q('state');
 assert.equal(sa.boards[ev.id].find(x=>x.nick==='Camille T.').data,null,'pronos des autres secrets avant la clôture');
 assert.equal((await g.q('results',{body:{event:ev.id,results:{qual:ids.slice(0,12)},phase:'second',rev:0}})).status,403);
 assert.equal((await g.q('post',{body:{message:'Pronos prêts !'}})).status,201);
 assert.equal((await g.q('post',{body:{message:'Trop rapide'}})).status,429);
 // L'organisateur annonce les 12 : l'étape 2 s'ouvre, l'étape 1 est fermée.
 assert.equal((await a.q('results',{body:{event:ev.id,results:{qual:ids.slice(0,12)},phase:'second',rev:0}})).status,200);
 assert.equal((await a.q('results',{body:{event:ev.id,results:{qual:ids.slice(0,12)},phase:'second',rev:0}})).status,409,'révision périmée refusée');
 assert.equal((await g.q('pick',{body:{event:ev.id,kind:'pre',data:{qual:ids.slice(1,13)}}})).status,409);
 assert.equal((await g.q('pick',{body:{event:ev.id,kind:'second',data:{second:ids.slice(20,25)}}})).status,400);
 assert.equal((await g.q('pick',{body:{event:ev.id,kind:'second',data:{second:ids.slice(0,5)}}})).status,200);
 // Finale
 assert.equal((await a.q('results',{body:{event:ev.id,results:official,phase:'done',rev:1}})).status,200);
 assert.equal((await g.q('pick',{body:{event:ev.id,kind:'second',data:{second:ids.slice(0,5)}}})).status,409);
 const one=await a.q('state'),two=await g.q('state');
 assert.deepEqual(one.boards[ev.id].map(x=>[x.nick,x.pts]),two.boards[ev.id].map(x=>[x.nick,x.pts]));
 assert.equal(one.boards[ev.id][0].nick,'Camille T.');assert.equal(one.boards[ev.id][0].pts,48);
 assert.deepEqual(one.boards[ev.id].find(x=>x.nick==='Camille T.').data.qual,ids.slice(0,12),'pronos révélés après la clôture');
 assert.equal(one.season.rows[0].pts,48);
 assert.equal(one.posts[0].body,'Pronos prêts !');
 const outsider=await player('Autre',{name:'Un autre salon'});
 const so=await outsider.q('state');assert.equal(so.posts.length,0);
 const priv=await a.q('event',{body:{def:{name:'Quiz privé',format:'q',qs:[{id:'x',t:'Oui ?',pts:1,o:[['o','Oui'],['n','Non']]}]},lockAt:Date.parse('2027-01-10T20:00:00+01:00')}});
 assert.equal((await outsider.q('pick',{body:{event:priv.id,kind:'pre',data:{ans:{x:'o'}}}})).status,404,'pas d’accès aux événements privés d’une autre ligue');
 assert.equal((await q('state',{token:outsider.token,league:a.league})).status,403,'pas d’accès à une ligue dont on ne fait pas partie');
});
test('API D1 : événements personnalisés, barème, clôture à l’heure, suppression',async t=>{
 const {q,player,clock}=sqlFixture(t);
 const a=await player('Capitaine',{name:'Salon Test'});
 const g=await player('Lou',{code:(await a.q('state')).league.invite});
 const lockAt=Date.parse('2027-02-26T21:00:00+01:00');
 const def={name:'César 2027',format:'q',qs:[{id:'film',t:'Meilleur film',pts:3,o:[['a','Film A'],['b','Film B']]},{id:'actrice',t:'Meilleure actrice',pts:2,o:[['c','Actrice C'],['d','Actrice D']]}]};
 assert.equal((await g.q('event',{body:{def,lockAt}})).status,403);
 const c=await a.q('event',{body:{def,lockAt}});assert.equal(c.status,201);
 assert.equal((await g.q('pick',{body:{event:c.id,kind:'pre',data:{ans:{film:'a'}}}})).status,400,'toutes les questions');
 assert.equal((await g.q('pick',{body:{event:c.id,kind:'pre',data:{ans:{film:'a',actrice:'d'}}}})).status,200);
 clock(lockAt);
 assert.equal((await g.q('pick',{body:{event:c.id,kind:'pre',data:{ans:{film:'b',actrice:'d'}}}})).status,409,'clôture à l’heure prévue');
 assert.equal((await a.q('results',{body:{event:c.id,results:{ans:{film:'a',actrice:'c'}},phase:'done',rev:0}})).status,200);
 let s=await g.q('state');assert.equal(s.boards[c.id][0].pts,3);
 const mfId=s.events.find(e=>e.ref==='mf2027').id;
 assert.equal((await g.q('rules',{body:{bareme:'express'}})).status,403,'seul l’organisateur change la règle');
 assert.equal((await a.q('rules',{body:{bareme:'potes'}})).status,200,'l’équipe de l’appli garde la main après le début');
 assert.equal((await a.q('event',{body:{id:mfId,def}})).status,400,'catalogue non modifiable');
 assert.equal((await a.q('event',{method:'DELETE',body:{event:c.id}})).status,200);
 s=await a.q('state');assert.equal(s.events.length,1);
});
test('origine croisée refusée, jeton invalide refusé',async t=>{
 const {q}=sqlFixture(t);
 assert.equal((await q('signup',{origin:'https://ailleurs.example',body:{email:'x@exemple.fr',first:'X',last:'Y',password:'motdepasse',terms:true}})).status,403);
 assert.equal((await q('state',{token:'0'.repeat(64)})).status,401);
});
test('migration : une ligue de la bêta garde ses joueurs et ses pronos Miss France',()=>{
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON;');
 sql.exec(readFileSync(new URL('../drizzle/0000_club.sql',import.meta.url),'utf8'));
 sql.prepare('INSERT INTO leagues VALUES(?,?,?,?,?,?,?,?)').run('L','AAAAAAAAAAAA','Bêta',1,10,20,JSON.stringify(ids.slice(0,12)),null);
 sql.prepare('INSERT INTO members VALUES(?,?,?,?,?,?,?)').run('M','L','h','A','a','admin',1);
 sql.prepare('INSERT INTO picks VALUES(?,?,?,?,?)').run('M',JSON.stringify(ids.slice(0,12)),JSON.stringify(ids.slice(0,5)),null,5);
 sql.exec(readFileSync(new URL('../drizzle/0001_events.sql',import.meta.url),'utf8'));
 const row=sql.prepare('SELECT * FROM league_events').get(),e=sql.prepare('SELECT * FROM entries').get();
 const ev=resolve({...row,lockAt:row.lock_at});assert.equal(ev.phase,'second');assert.equal(ev.results.qual.length,12);
 assert.deepEqual(JSON.parse(e.data).second,ids.slice(0,5));sql.close();
});
test('l’essai local utilise les mêmes règles que le serveur',async()=>{
 const core=createCore(memoryStore());
 const {token}=(await core('POST','signup',{email:'toi@essai.local',first:'Toi',last:'Essai',password:'motdepasse',terms:true})).data;
 const {league}=(await core('POST','create',{name:'Essai'},token)).data;
 const s=(await core('GET','state',{league},token)).data;
 assert.equal(s.events.length,1);
 assert.equal((await core('POST','pick',{league,event:s.events[0].id,kind:'pre',data:{qual:ids.slice(0,12)}},token)).status,200);
 assert.equal((await core('POST','pick',{league,event:s.events[0].id,kind:'second',data:{second:ids.slice(0,5)}},token)).status,409);
});
test('le Worker sert le site et ses modules, avec une politique de sécurité',async()=>{
 const r=await worker.fetch(new Request('https://jeu.example/'),{});
 assert.equal(r.status,200);const html=await r.text();assert.match(html,/Inviter sur WhatsApp/);assert.match(html,/Lancer la démo/);
 assert.match(r.headers.get('content-security-policy'),/default-src 'self'/);
 for(const f of ['app.mjs','game.mjs','core.mjs','memory.mjs']){const m=await worker.fetch(new Request('https://jeu.example/'+f),{});assert.equal(m.status,200);assert.match(m.headers.get('content-type'),/javascript/);}
});

test('comptes : inscription, connexion sur un 2e appareil, données, suppression',async t=>{
 const {q,player,sql}=sqlFixture(t);
 const body={email:'Jimmy@Exemple.fr',first:'Jimmy',last:'Turi',password:'un-bon-mot-de-passe',terms:true,optin:true};
 assert.equal((await q('signup',{body:{...body,terms:false}})).status,400,'conditions obligatoires');
 assert.equal((await q('signup',{body:{...body,email:'pas-un-mail'}})).status,400);
 assert.equal((await q('signup',{body:{...body,password:'court'}})).status,400);
 const s=await q('signup',{body});assert.equal(s.status,201);
 assert.equal((await q('signup',{body:{...body,email:'jimmy@exemple.fr'}})).status,409,'un seul compte par e-mail');
 const row=sql.prepare('SELECT * FROM accounts').get();
 assert.equal(row.first,'Jimmy');assert.equal(row.optin,1);assert.notEqual(row.pwhash,body.password);assert.equal(row.pwhash.length,64);
 assert.equal((await q('login',{body:{email:'jimmy@exemple.fr',password:'mauvais'}})).status,401);
 const l2=await q('login',{body:{email:'jimmy@exemple.fr',password:body.password}});assert.equal(l2.status,200);assert.notEqual(l2.token,s.token);
 // Les deux appareils voient la même ligue.
 const c=await q('create',{token:s.token,body:{name:'Ligue partagée'}});
 const me=await q('me',{token:l2.token});assert.equal(me.account.email,'Jimmy@Exemple.fr');assert.deepEqual(me.leagues.map(x=>x.id),[c.league]);
 assert.equal((await q('state',{token:l2.token,league:c.league})).me.role,'admin');
 // Les autres joueurs ne voient jamais l'e-mail.
 const g=await player('Lou',{code:(await q('state',{token:s.token,league:c.league})).league.invite});
 assert.doesNotMatch(JSON.stringify(await g.q('state')),/exemple\.fr/i);
 assert.equal((await q('account',{token:s.token,body:{first:'Jim',optin:false}})).status,200);
 assert.equal((await q('me',{token:s.token})).account.first,'Jim');
 assert.equal((await q('logout',{token:l2.token,body:{}})).status,200);assert.equal((await q('me',{token:l2.token})).status,401);
 assert.equal((await q('account',{method:'DELETE',token:s.token,body:{password:'mauvais'}})).status,403);
 assert.equal((await q('account',{method:'DELETE',token:s.token,body:{password:body.password}})).status,200);
 assert.equal((await q('me',{token:s.token})).status,401);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM accounts WHERE emailkey='jimmy@exemple.fr'").get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM members WHERE league=?').get(c.league).n,1,'seul Lou reste dans la ligue');
});
test('export des comptes réservé à la clé du site, en CSV',async t=>{
 const {q,player}=sqlFixture(t);await player('Ana');
 assert.equal((await q('owner/accounts',{token:'x'})).status,401,'sans clé configurée, refus');
});
test('une place de l’ancienne version se rattache au compte',async t=>{
 const {q,player,sql}=sqlFixture(t);
 const a=await player('Capitaine',{name:'Bêta'});
 const legacy='ab'.repeat(32);
 const {hash}=await import('../src/core.mjs');
 sql.prepare("INSERT INTO members(id,league,tokenhash,nick,nickkey,role,created) VALUES('old',?,?,'Ancien','ancien','player',1)").run(a.league,await hash(legacy));
 const b=await player('Bea');
 const r=await q('claim',{token:b.token,body:{legacy}});assert.equal(r.status,200);assert.equal(r.league,a.league);
 assert.equal((await q('state',{token:b.token,league:a.league})).me.nick,'Ancien');
 assert.equal((await q('claim',{token:a.token,body:{legacy}})).status,409,'une seule fois');
});
test('tours réglables : 10 gardés puis 3 classés sur Miss France',async t=>{
 const {player}=sqlFixture(t);
 const a=await player('Capitaine',{name:'Ligue'});
 let s=await a.q('state');const id=s.events[0].id;
 assert.equal((await a.q('event',{body:{id,cfg:{n:10,k:10}}})).status,400);
 assert.equal((await a.q('event',{body:{id,cfg:{n:10,k:3}}})).status,200);
 s=await a.q('state');const ev=resolve(s.events[0]);
 assert.equal(ev.n,10);assert.equal(ev.k,3);assert.deepEqual(ev.slots,['Miss France 2027','1re dauphine','2e dauphine']);
 assert.equal(maxPts(ev),10+9+18);
 assert.equal((await a.q('pick',{body:{event:id,kind:'pre',data:{qual:ids.slice(0,9)}}})).status,400,'il faut 10 noms');
assert.equal((await a.q('pick',{body:{event:id,kind:'pre',data:{qual:ids.slice(0,10)}}})).status,200);
 assert.equal((await a.q('results',{body:{event:id,results:{qual:ids.slice(0,10)},phase:'second',rev:ev.rev}})).status,200);
 assert.equal((await a.q('event',{body:{id,cfg:{n:12,k:5}}})).status,409,'figé une fois la soirée commencée');
});

test('si l’organisateur supprime son compte, le plus ancien membre reprend la ligue',async t=>{
 const {q,player}=sqlFixture(t);
 const a=await player('Capitaine',{name:'Ligue'});const inv=(await a.q('state')).league.invite;
 const b=await player('Bea',{code:inv});const c=await player('Cyril',{code:inv});
 const pw=(await q('login',{body:{email:'capitaine1@exemple.fr',password:'motdepasse-1'}}));assert.equal(pw.status,200);
 assert.equal((await q('account',{method:'DELETE',token:a.token,body:{password:'motdepasse-1'}})).status,200);
 assert.equal((await b.q('state')).me.role,'admin');assert.equal((await c.q('state')).me.role,'player');
});

test('stockage Netlify Blobs : 40 joueurs en même temps, aucune écriture perdue',async()=>{
 const kv=memoryKV({jitter:true}),core=createCore(kvStore(kv),undefined,{customEvents:true});const run=(m,a,b,t)=>core(m,a,b,t).then(r=>{if(r.status>=400)throw Error(a+' '+r.status+' '+r.data.error);return r.data;});
 const boss=await run('POST','signup',{email:'boss@x.fr',first:'Boss',last:'Un',password:'motdepasse',terms:true});
 const {league}=await run('POST','create',{name:'Grosse ligue'},boss.token);
 const st=await run('GET','state',{league},boss.token),ev=st.events[0].id;
 const players=await Promise.all(Array.from({length:40},(_,i)=>run('POST','signup',{email:'p'+i+'@x.fr',first:'Joueur',last:'N'+i,password:'motdepasse',terms:true})));
 await Promise.all(players.map(p=>run('POST','join',{code:st.league.invite},p.token)));
 await Promise.all(players.map((p,i)=>run('POST','pick',{league,event:ev,kind:'pre',data:{qual:ids.slice(i%19,i%19+12)}},p.token)));
 await Promise.all(players.map((p,i)=>core('POST','post',{league,message:'Message '+i},p.token)));
 const end=await run('GET','state',{league},boss.token);
 assert.equal(end.players,41);assert.equal(end.boards[ev].filter(r=>r.ready).length,40);assert.equal(end.posts.length,40);
 assert.equal(new Set(end.boards[ev].map(r=>r.nick)).size,41,'pseudos uniques');
 assert.equal((await core('POST','signup',{email:'BOSS@x.fr',first:'B',last:'U',password:'motdepasse',terms:true})).status,409,'e-mail unique');
});

test('catalogue du site : publié une fois, joué dans toutes les ligues, résultats saisis une seule fois',async t=>{
 const {player}=sqlFixture(t,'boss1@exemple.fr');
 const boss=await player('Boss',{name:'Ligue du boss'});
 const a=await player('Alice',{name:'Ligue A'}),b=await player('Bob',{name:'Ligue B'});
 const sa=await a.q('state');assert.equal(sa.events.length,1);assert.ok(sa.events[0].global);assert.equal(sa.events[0].ref,'mf2027');
 assert.equal(sa.me.owner,false);assert.equal((await boss.q('state')).me.owner,true);
 // Un organisateur de ligue ne touche pas au catalogue.
 const mf=sa.events[0].id;
 assert.equal((await a.q('event',{body:{id:mf,bareme:'express'}})).status,403);
 assert.equal((await a.q('event',{body:{scope:'global',def:{name:'Match',format:'q',qs:[{id:'g',t:'Qui gagne ?',pts:3,o:[['a','A'],['b','B']]}]}}})).status,403);
 // Le site publie un match : il apparaît partout.
 const def={name:'Finale de foot',format:'q',qs:[{id:'g',t:'Qui gagne ?',pts:3,o:[['a','A'],['b','B']]}]};
 const lockAt=Date.parse('2026-12-20T20:00:00+01:00');
 const g=await boss.q('event',{body:{scope:'global',def,lockAt}});assert.equal(g.status,201);
 assert.equal((await b.q('state')).events.length,2);
 assert.equal((await a.q('pick',{body:{event:g.id,kind:'pre',data:{ans:{g:'a'}}}})).status,200);
 assert.equal((await b.q('pick',{body:{event:g.id,kind:'pre',data:{ans:{g:'b'}}}})).status,200);
 assert.equal((await a.q('results',{body:{event:g.id,results:{ans:{g:'a'}},phase:'done',rev:0}})).status,403);
 assert.equal((await boss.q('results',{body:{event:g.id,results:{ans:{g:'a'}},phase:'done',rev:0}})).status,200);
 assert.equal((await a.q('state')).boards[g.id][0].pts,3);assert.equal((await b.q('state')).boards[g.id][0].pts,0);
 // Chaque ligue garde ses propres événements privés.
 assert.equal((await a.q('event',{body:{def:{...def,name:'Match du quartier'},lockAt}})).status,201);
 assert.equal((await a.q('state')).events.length,3);assert.equal((await b.q('state')).events.length,2);
 assert.equal((await boss.q('event',{method:'DELETE',body:{event:mf}})).status,400,'Miss France reste au catalogue');
});

test('compétition publique : chaque compte y entre, joue Miss France et parle au forum ; pronos perso « bientôt »',async()=>{
 for(const mk of [()=>memoryStore(),()=>kvStore(memoryKV({jitter:true}))]){
  const core=createCore(mk(),()=>Date.parse('2026-12-01T12:00:00Z'),{owners:['boss@exemple.fr']});
  const run=async(m,a,b,t,want)=>{const r=await core(m,a,b,t);if(want?r.status!==want:r.status>=400)throw Error(a+' '+r.status+' '+JSON.stringify(r.data));return r.data;};
  const su=(first,email)=>run('POST','signup',{first,last:'Test',email,password:'motdepasse1',terms:true}).then(x=>x.token);
  const ana=await su('Ana','ana@exemple.fr'),bob=await su('Bob','bob@exemple.fr'),boss=await su('Boss','boss@exemple.fr');
  const me=await run('GET','me',{},ana);
  assert.equal(me.leagues.length,0);assert.equal(me.public.id,GLOBAL);assert.equal(me.custom,false);
  const st=await run('GET','state',{league:GLOBAL},ana);
  assert.equal(st.league.public,true);assert.equal(st.players,3);assert.deepEqual(st.events.map(e=>e.id),['g-mf2027']);
  await run('POST','post',{league:GLOBAL,message:'Salut tout le monde'},bob);
  assert.equal((await run('GET','chat',{league:GLOBAL},ana)).posts.at(-1).body,'Salut tout le monde');
  // Pronos perso : fermés aux joueurs pour l'instant, ouverts à l'équipe de l'appli.
  const lg=(await run('POST','create',{name:'Les potes'},ana)).league;
  await run('POST','event',{league:lg,def:{format:'q',name:'Quiz',qs:[{q:'Oui ?',opts:['Oui','Non'],pts:1}]}},ana,403);
  await run('POST','event',{league:GLOBAL,def:{format:'q',name:'Quiz',qs:[{q:'Oui ?',opts:['Oui','Non'],pts:1}]}},ana,403);
  assert.equal((await run('GET','me',{},ana)).leagues.length,1);
  // Suppression du compte : il quitte aussi la compétition publique.
  await run('DELETE','account',{password:'motdepasse1'},bob);
  assert.equal((await run('GET','state',{league:GLOBAL},ana)).players,2);
  assert.ok(boss);
 }
});

test.skip('chaque ligue choisit sa règle pour Miss France (obsolète : une seule règle depuis le 12 déc.)',async()=>{
 const core=createCore(memoryStore(),()=>Date.parse('2026-12-01T12:00:00Z'));
 const run=async(m,a,b,t,want)=>{const r=await core(m,a,b,t);if(want?r.status!==want:r.status>=400)throw Error(a+' '+r.status+' '+JSON.stringify(r.data));return r.data;};
 const su=(first,email)=>run('POST','signup',{first,last:'Test',email,password:'motdepasse1',terms:true}).then(x=>x.token);
 const ana=await su('Ana','ana@exemple.fr'),bob=await su('Bob','bob@exemple.fr');
 const a=(await run('POST','create',{name:'Ligue express',bareme:'express'},ana)).league;
 const b=(await run('POST','create',{name:'Ligue des potes'},bob)).league;
 const sa=await run('GET','state',{league:a},ana),sb=await run('GET','state',{league:b},bob);
 assert.equal(sa.league.bareme,'express');assert.equal(sa.events[0].bareme,'express');assert.equal(sb.events[0].bareme,'potes');
 const inv=sa.league.invite;await run('POST','join',{code:inv},bob);
 await run('POST','rules',{league:a,bareme:'express'},bob,403);
 await run('POST','rules',{league:a,bareme:'express'},ana);
 await run('POST','rules',{league:a,bareme:'escalier'},ana,400);
 assert.equal((await run('GET','state',{league:a},bob)).events[0].bareme,'express');
 assert.equal((await run('GET','state',{league:b},bob)).events[0].bareme,'potes');
});

// PostgreSQL (Supabase) : lancé seulement avec PG_TEST_URL, sur une base jetable (elle est vidée).
test('reprise Netlify Blobs → PostgreSQL, puis même jeu sur PostgreSQL',{skip:!process.env.PG_TEST_URL},async()=>{
 const {pgDB}=await import('../src/pg.mjs'),{kvToSql}=await import('../src/migrate.mjs'),{sqlStore}=await import('../src/api.mjs');
 const T=Date.parse('2026-12-08T12:00:00Z'),kv=memoryKV(),opts={owners:['boss@exemple.fr']};
 const run=core=>async(m,a,b,t)=>{const r=await core(m,a,b,t);if(r.status>=400)throw Error(a+' '+r.status+' '+JSON.stringify(r.data));return r.data;};
 const k=run(createCore(kvStore(kv),()=>T,opts));
 const su=(first,email)=>k('POST','signup',{first,last:'Test',email,password:'motdepasse1',terms:true}).then(x=>x.token);
 const ana=await su('Ana','ana@exemple.fr'),bob=await su('Bob','bob@exemple.fr');
 const lg=(await k('POST','create',{name:'Les potes',bareme:'express'},ana)).league;
 await k('POST','join',{code:(await k('GET','state',{league:lg},ana)).league.invite},bob);
 const qual=CANDS.slice(0,12).map(c=>c[0]);
 await k('POST','pick',{league:lg,event:'g-mf2027',kind:'pre',data:{qual,rank:qual.slice(0,5),bonus:{}}},bob);
 await k('POST','post',{league:lg,message:'Salut'},ana);await k('POST','post',{league:GLOBAL,message:'Forum'},bob);
 const before=await k('GET','state',{league:lg},bob);
 const db=pgDB(process.env.PG_TEST_URL,{max:4});
 try{
  await db.sql.unsafe('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');await db.ready();
  const n=await kvToSql(kv,db);assert.equal(n.accounts,2);assert.equal(n.sessions,2);
  assert.deepEqual(await kvToSql(kv,db),n,'relançable sans doublon');
  const p=run(createCore(sqlStore(db),()=>T,opts));
  const after=await p('GET','state',{league:lg},bob);
  for(const f of ['league','me','players','mine','events'])assert.deepEqual(after[f],before[f],f);
  assert.deepEqual(after.posts.map(x=>x.body),['Salut']);
  assert.deepEqual((await p('GET','chat',{league:GLOBAL},ana)).posts.map(x=>x.body),['Forum']);
  // On continue à jouer sur PostgreSQL : nouveau compte, connexion, suppression.
  const cam=(await p('POST','signup',{first:'Cam',last:'Test',email:'cam@exemple.fr',password:'motdepasse1',terms:true})).token;
  await p('POST','join',{code:after.league.invite},cam);
  assert.equal((await p('GET','state',{league:lg},ana)).players,3);
  await p('DELETE','account',{password:'motdepasse1'},ana);
  const s=await p('GET','state',{league:lg},bob);assert.equal(s.players,2);assert.equal(s.members??s.players,2);
  assert.ok((await p('POST','login',{email:'bob@exemple.fr',password:'motdepasse1'})).token);
 }finally{await db.end();}
});

test('liste des joueurs : visible seulement par l’équipe de l’appli',async()=>{
 const core=createCore(memoryStore(),()=>Date.parse('2026-12-12T12:00:00Z'),{owners:['boss@exemple.fr']});
 const su=(first,email)=>core('POST','signup',{first,last:'Test',email,password:'motdepasse1',terms:true}).then(r=>r.data.token);
 const boss=await su('Boss','boss@exemple.fr'),ana=await su('Ana','ana@exemple.fr');
 assert.equal((await core('GET','users',{},ana)).status,403);
 const r=await core('GET','users',{},boss);assert.equal(r.status,200);
 assert.deepEqual(r.data.users.map(u=>u.email).sort(),['ana@exemple.fr','boss@exemple.fr']);
 assert.ok(r.data.users.every(u=>!('pwhash' in u)&&!('salt' in u)));
});

test.skip('compétitions publiques par règle : chacun son classement, mêmes résultats officiels',async()=>{
 for(const mk of [()=>memoryStore(),()=>kvStore(memoryKV({jitter:true}))]){
  const core=createCore(mk(),()=>Date.parse('2026-12-12T12:00:00Z'),{owners:['boss@exemple.fr']});
  const run=async(m,a,b,t)=>{const r=await core(m,a,b,t);if(r.status>=400)throw Error(a+' '+r.status+' '+JSON.stringify(r.data));return r.data;};
  const ana=(await run('POST','signup',{first:'Ana',last:'T',email:'ana@exemple.fr',password:'motdepasse1',terms:true})).token;
  const me=await run('GET','me',{},ana);assert.deepEqual(me.publics.map(p=>p.bareme),['potes','express']);assert.equal(me.leagues.length,0);
  for(const p of me.publics){const s=await run('GET','state',{league:p.id},ana);assert.equal(s.league.public,true);assert.equal(s.events[0].bareme,p.bareme);assert.equal(s.players,1);}
  const qual=CANDS.slice(0,12).map(c=>c[0]);
  await run('POST','pick',{league:'__pub_express__',event:'g-mf2027',kind:'pre',data:{qual,rank:qual.slice(0,5),bonus:{}}},ana);
  const s=await run('GET','state',{league:'__pub_express__'},ana);assert.ok(s.mine['g-mf2027']);
  assert.equal((await run('GET','state',{league:GLOBAL},ana)).mine['g-mf2027'],null,'chaque compétition a son prono');
  assert.equal((await run('GET','me',{},ana)).leagues.length,0);
 }
});
