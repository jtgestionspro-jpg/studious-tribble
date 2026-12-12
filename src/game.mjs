// Moteur commun du Club des Couronnes : catalogue, barèmes, validation et classement.
// Ce module tourne à la fois sur le serveur (Worker) et dans le navigateur (essai local).
export const CANDS=[["als","Alsace","Chiara Blazevic","24 ans, étudiante en événementiel. Elle vise le top 5, et elle le dit."],
 ["aqu","Aquitaine","Solène Videau","22 ans, étudiante en école de mode, ex-Miss Bordeaux."],
 ["auv","Auvergne","Lina Berthelier","24 ans, ingénieure commerciale en alternance."],
 ["bou","Bourgogne","Ilona Perrot","23 ans, infirmière en psychiatrie et danseuse."],
 ["bre","Bretagne","Margot Ferré-Bernard","20 ans, étudiante en droit, future juge des enfants."],
 ["cen","Centre-Val de Loire","Justine Bourrelier","25 ans, responsable marketing chez Burger King."],
 ["cha","Champagne-Ardenne","Céline Leduc","23 ans, des Ardennes."],
 ["cor","Corse","Satine Nomary","19 ans, hôtesse de l'air chez Air Corsica."],
 ["caz","Côte d’Azur","May Haoues","19 ans, étudiante à l'EDHEC Nice. Permis bateau à 16 ans."],
 ["fra","Franche-Comté","Emma Ninot","21 ans, infirmière et sauveteuse en mer."],
 ["gua","Guadeloupe","Julia Désirée","20 ans, conseillère beauté et plongeuse."],
 ["guy","Guyane","Sandra Justine","23 ans, infirmière en petite enfance à Kourou."],
 ["idf","Île-de-France","Camilla Alash","23 ans, étudiante en journalisme, ex-joueuse de tennis de haut niveau."],
 ["lan","Languedoc","Candice Gauch","29 ans, consultante, ex-Miss Paris. A nagé avec des requins."],
 ["lim","Limousin","Élise Escuriol","22 ans, étudiante en gestion à Brive."],
 ["lor","Lorraine","Léane Froment","Étudiante en commerce, cavalière, grande voyageuse."],
 ["mar","Martinique","Maureen Lucea-Merlin","24 ans, manager en maison de retraite."],
 ["may","Mayotte","Emma Saïd Issouf","24 ans, basketteuse, future prof des écoles."],
 ["mid","Midi-Pyrénées","Carla Rachail","23 ans, ex-rugbywoman du Stade Toulousain, future gendarme."],
 ["nor","Nord-Pas-de-Calais","Shana Mendes","18 ans, étudiante en langues, cavalière en compétition."],
 ["nmd","Normandie","Pauline Gourlez","21 ans, comptable, cavalière et photographe."],
 ["nca","Nouvelle-Calédonie","Lana Prost","17 ans, lycéenne. La plus jeune du concours."],
 ["pdl","Pays de la Loire","Maëlle Hamon","23 ans, accompagne des élèves handicapés."],
 ["pic","Picardie","Marie Villez","26 ans, chargée de com' à Amiens, ex-Miss Somme."],
 ["poi","Poitou-Charentes","Mandy Goudal","38 ans, maman de 2, vend des robes de mariée. La doyenne."],
 ["pro","Provence","Ophélie Vitalbo","27 ans, kiné à Paris."],
 ["reu","Réunion","Laëtitia Roguet","20 ans, future préparatrice en pharmacie."],
 ["rho","Rhône-Alpes","Julia Grid-Costantino","23 ans, Lyonnaise, ex-Miss Rhône."],
 ["rou","Roussillon","Juliette Gauthier","22 ans, kiné, bosse avec des enfants handicapés."],
 ["smb","Saint-Martin / Saint-Barthélemy","Naïla Parotte","22 ans, comptable et mannequin."],
 ["tah","Tahiti","Leia Diard","22 ans, prof de danse tahitienne, née à Tours."]];
export const FACTS=["Mandy Goudal (Poitou-Charentes) a 38 ans : la candidate la plus âgée de l'histoire","Lana Prost (Nouvelle-Calédonie) a 17 ans et passe son bac cette année","Carla Rachail (Midi-Pyrénées) a joué au rugby au Stade Toulousain","Candice Gauch (Languedoc) parle occitan","Satine Nomary (Corse) est hôtesse de l'air","Emma Ninot (Franche-Comté) est sauveteuse en mer bénévole","Chiara Blazevic (Alsace) vise au minimum le top 5","31 candidates, 12 places en demi-finale, 1 couronne"];
export const MF_SOURCE='https://tf1pro.com/sites/default/files/pdf/2026-11/LISTE%20MISS%20FRANCE%202027.pdf';
export const MF={id:'mf2027',name:'Miss France 2027',kick:'SAMEDI 12 DÉC. · 21H10 · TF1',format:'sel',n:12,k:5,
 startAt:Date.parse('2026-12-12T21:10:00+01:00'),expressAt:Date.parse('2026-12-12T22:00:00+01:00'),lockAt:Date.parse('2026-12-12T22:15:00+01:00'),endAt:Date.parse('2026-12-13T04:00:00+01:00'),cands:CANDS.map(([id,reg,,bio])=>[id,reg,reg,bio]),
 slots:['Miss France 2027','1re dauphine','2e dauphine','3e dauphine','4e dauphine'],
 bonusDefs:[['culture','Meilleure note au test de culture générale',3],['first','La 1re Miss appelée en demi-finale',2],['last','La 12e et dernière appelée',2]],
 votes:[['robe70','Plus belle tenue du tableau années 70'],['robe18','Plus belle tenue du tableau XVIIIe siècle'],['robe2000','Plus belle tenue du tableau années 2000'],['regional','Plus beau costume régional'],['discours','Meilleur discours des 12']],
 facts:FACTS,qual:'demi-finalistes',ask:'Qui passe en demi-finale ?',search:'Chercher une Miss ou une région',win:'la Miss',sash:'MISS ',
 link:'https://www.ozap.com/diapo/miss-france-2027-decouvrez-les-photos-officielles-des-31-candidates/658086',linkTxt:'Les 31 portraits officiels ↗'};
export const CATALOG={mf2027:MF};
export const BAR={
 potes:{name:'Le prono des potes',tag:'en live pendant l’émission',desc:'Avant le direct : tes qualifiés, 1 pt chacun. Après leur annonce : tes finalistes dans l’ordre, 2 pts par finaliste trouvé (1 s’il n’était pas dans ta liste de départ), puis 10, 5, 3, 2, 1 pts pour chaque place exacte. Bonus fidélité : +1 par finaliste officiel déjà dans ta liste de départ.'},
 express:{name:'Express',tag:'tout avant 22 h, puis clôture totale',desc:'Tes qualifiés et ton podium avant 22 h (pendant le début de l’émission), rien à faire ensuite : 1 pt par qualifié trouvé, 3 pts par finaliste présent dans ton podium, 10 pts pour le bon vainqueur.'},
 escalier:{name:'Escalier et 2e chance',tag:'le barème expert',desc:'Les qualifiés rapportent de plus en plus, ton podium d’avant-soirée vaut double, une 2e chance à moitié prix après l’annonce, et des paris bonus.'}};
export const TEMPLATES=[
 {key:'ceremonie',label:'Cérémonie de récompenses',hint:'César, Oscars, Victoires de la musique, Ballon d’Or : un gagnant par catégorie.',format:'q',qs:'Meilleur film | 3\n- \n- \n\nMeilleure actrice | 2\n- \n- \n\nMeilleur acteur | 2\n- \n- \n'},
 {key:'concours',label:'Concours ou télé-crochet',hint:'Eurovision, Star Academy, The Voice, Koh-Lanta : qualifiés puis podium classé.',format:'sel',n:10,k:3},
 {key:'match',label:'Match ou tournoi',hint:'Vainqueur, premier buteur, nombre de buts : des paris simples.',format:'q',qs:'Qui gagne le match ? | 3\n- Équipe à domicile\n- Match nul\n- Équipe à l’extérieur\n\nPremier buteur | 2\n- \n- \n\nPlus de 2,5 buts ? | 1\n- Oui\n- Non\n'},
 {key:'libre',label:'Questions libres',hint:'Tes propres questions, pour n’importe quelle soirée.',format:'q',qs:''}];
export const LIMITS={events:12,cands:60,qs:30,opts:12,members:50};
export const PHASES={sel:['open','show','second','show2','done'],q:['open','show','done']};

const RPT=[10,5,3,2,1];
export const rp=i=>RPT[i]??1;
export const V1={in:4,exact:5,miss:15,perfect:20},V2={in:2,exact:3,miss:8,perfect:10};
export const stairV=(i,n)=>i===n?5:1+Math.floor((i-1)/Math.ceil(n/3));
export const stair=(h,n)=>{let p=0;for(let i=1;i<=h;i++)p+=stairV(i,n);return p;};
export const slug=(s,used)=>{let b=String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,28)||'x',id=b,i=2;while(used.has(id))id=b+'-'+i++;used.add(id);return id;};
const ID=/^[a-z0-9-]{1,40}$/;
const clean=(x,max)=>typeof x==='string'?x.normalize('NFKC').replace(/[\x00-\x1f\x7f]/g,' ').trim().replace(/\s+/g,' ').slice(0,max):'';
const bad=m=>Object.assign(Error(m),{status:400});

/** Tours d'un événement du catalogue, réglables par l'organisateur : n gardés au 1er tour, k au 2e (puis classés de 1 à k). */
export function checkCfg(base,c){
 const n=Math.round(+c?.n),k=Math.round(+c?.k),max=base.cands.length;
 if(!(n>=2&&n<max))throw bad('Le 1er tour doit garder entre 2 et '+(max-1)+' noms.');
 if(!(k>=1&&k<n&&k<=10))throw bad('Le 2e tour doit garder moins de noms que le 1er (10 au maximum).');
 return {n,k};
}
/** Vérifie et normalise la définition d'un événement créé par un organisateur. */
export function checkDef(d){
 if(!d||typeof d!=='object')throw bad('Événement invalide.');
 const name=clean(d.name,60),kick=clean(d.kick,80);if(name.length<2)throw bad('Donne un nom à l’événement.');
 if(d.format==='sel'){
  const seen=new Set(),names=new Set(),cands=[];
  for(const c of Array.isArray(d.cands)?d.cands.slice(0,LIMITS.cands):[]){
   const id=String(c?.[0]??''),nm=clean(c?.[2],40);if(!ID.test(id)||seen.has(id)||!nm||names.has(nm.toLowerCase()))continue;
   seen.add(id);names.add(nm.toLowerCase());cands.push([id,clean(c[1],40),nm,'']);
  }
  const n=Math.round(+d.n),k=Math.round(+d.k);
  if(cands.length<3)throw bad('Ajoute au moins 3 participants.');
  if(!(n>=1&&n<cands.length))throw bad('Le nombre de qualifiés doit être inférieur au nombre de participants ('+cands.length+').');
  if(!(k>=1&&k<n&&k<=10))throw bad('Le podium doit être plus petit que le nombre de qualifiés (10 places maximum).');
  return {name,kick,format:'sel',n,k,second:d.second!==false,cands};
 }
 if(d.format==='q'){
  const ids=new Set(),qs=[];
  for(const q of Array.isArray(d.qs)?d.qs.slice(0,LIMITS.qs):[]){
   const id=String(q?.id??''),t=clean(q?.t,90);if(!ID.test(id)||ids.has(id)||!t)continue;
   const os=new Set(),o=[];for(const x of Array.isArray(q.o)?q.o.slice(0,LIMITS.opts):[]){const oid=String(x?.[0]??''),ot=clean(x?.[1],50);if(ID.test(oid)&&!os.has(oid)&&ot){os.add(oid);o.push([oid,ot]);}}
   if(o.length<2)continue;ids.add(id);qs.push({id,t,pts:Math.max(1,Math.min(50,Math.round(+q.pts)||1)),o});
  }
  if(!qs.length)throw bad('Ajoute au moins une question avec deux réponses possibles.');
  return {name,kick,format:'q',qs};
 }
 throw bad('Type de jeu inconnu.');
}

/** Transforme une ligne d'événement de ligue (stockée) en événement complet prêt à jouer. */
export function resolve(row){
 let base;
 if(row.ref){base=CATALOG[row.ref];if(!base)return null;base={...base};}
 else{try{base=checkDef(typeof row.def==='string'?JSON.parse(row.def):row.def);}catch{return null;}}
 if(row.ref&&row.def){try{const c=checkCfg(base,typeof row.def==='string'?JSON.parse(row.def):row.def);
  if(c.k!==base.k&&base.slots)base.slots=Array.from({length:c.k},(_,i)=>i===0?base.slots[0]:i+(i===1?'re':'e')+' dauphine');
  if(c.n!==base.n&&base.bonusDefs)base.bonusDefs=base.bonusDefs.map(b=>b[0]==='last'?['last','La '+c.n+'e et dernière appelée',b[2]]:b);
  Object.assign(base,c);}catch{}}
 const ev={...base,id:row.id,ref:row.ref||null,lockAt:+row.lockAt||base.lockAt||0,phase:row.phase||'open',rev:+row.rev||0,pos:+row.pos||0};
 if(ev.format==='sel'){
  ev.bareme=BAR[row.bareme]?row.bareme:'potes';
  // Express : tout se ferme au début de l'émission, même si les 12 restent ouvertes plus tard pour la Règle 1.
  if(ev.bareme!=='potes'&&(base.expressAt||base.startAt))ev.lockAt=Math.min(ev.lockAt,base.expressAt||base.startAt);
  if(!ev.slots)ev.slots=Array.from({length:ev.k},(_,i)=>i===0?'Vainqueur':(i+1)+'e place');
  if(!row.ref)Object.assign(ev,{qual:'qualifiés',ask:'Qui se qualifie ?',search:'Chercher un nom',win:'le vainqueur',sash:''});
  ev.bonusDefs=base.bonusDefs||[['first','Premier nom annoncé parmi les qualifiés',2],['last','Dernier nom annoncé parmi les qualifiés',2]];
  ev.second=ev.bareme==='potes'?true:ev.bareme==='express'?false:base.second!==false;
  ev.bonus=ev.bareme==='escalier'?ev.bonusDefs:[];
  ev.pre=ev.bareme!=='potes';
  ev.by=Object.fromEntries(ev.cands.map(c=>[c[0],c]));
 }
 ev.results=normResults(ev,typeof row.results==='string'?safeJSON(row.results,{}):row.results||{});
 return ev;
}
const safeJSON=(s,d)=>{try{return JSON.parse(s)??d;}catch{return d;}};
const uniq=(a,ok,max)=>{const out=[];for(const x of Array.isArray(a)?a:[])if(typeof x==='string'&&ok(x)&&!out.includes(x)&&out.length<max)out.push(x);return out;};
export function normResults(ev,r){
 if(ev.format==='q'){const ans={};for(const q of ev.qs){const a=r?.ans?.[q.id];if(q.o.some(o=>o[0]===a))ans[q.id]=a;}return {ans};}
 const ok=id=>!!ev.by[id],qual=uniq(r?.qual,ok,ev.n),fin=uniq(r?.fin,x=>qual.includes(x),ev.k);
 const rank=Array.from({length:ev.k},(_,i)=>{const x=r?.rank?.[i];return typeof x==='string'&&qual.includes(x)?x:'';});
 for(let i=0;i<rank.length;i++)if(rank[i]&&rank.indexOf(rank[i])!==i)rank[i]='';
 const bonus={};for(const [key] of ev.bonusDefs)if(ok(r?.bonus?.[key]))bonus[key]=r.bonus[key];
 return {qual,fin,rank,bonus,secDone:!!r?.secDone,secUntil:Number(r?.secUntil)||0};
}
export const isLocked=(ev,now)=>ev.phase!=='open'||now>=ev.lockAt;
export const SEC_MIN=30;
export const secOpen=(ev,now=Date.now())=>ev.format==='sel'&&ev.second&&ev.phase==='second'&&!(ev.results?.secUntil&&now>=ev.results.secUntil);
export function hasRes(ev){const r=ev.results;return ev.format==='q'?Object.values(r.ans).some(Boolean):r.qual.length>0||r.fin.length>0||r.rank.some(Boolean)||Object.values(r.bonus).some(Boolean);}

/** Valide un pronostic envoyé par un joueur. kind : « pre » (avant la clôture) ou « second » (après l'annonce des qualifiés). */
export function checkPick(ev,kind,data,old,now){
 if(kind==='second'){
  if(!secOpen(ev,now))throw Object.assign(Error('Le top 5 est fermé (30 min après l’annonce des 12).'),{status:409});
  const r=uniq(data?.second,x=>ev.results.qual.includes(x),ev.k);
  if(r.length!==ev.k)throw bad('Classe '+ev.k+' noms parmi les '+ev.qual+' annoncés.');
  // Top 5 déjà validé : on peut seulement changer l'ordre de ces 5, pas en prendre d'autres.
  const was=(old?.second||[]).filter(x=>ev.results.qual.includes(x));
  if(was.length===ev.k&&(r.some(x=>!was.includes(x))))throw bad('Tu as déjà validé tes '+ev.k+' : tu peux seulement changer leur ordre.');
  return {...(old||{qual:[],rank:[],bonus:{}}),second:r};
 }
 if(isLocked(ev,now))throw Object.assign(Error('Les pronos sont fermés pour cet événement.'),{status:409});
 if(ev.format==='q'){
  const ans={};for(const q of ev.qs){const a=data?.ans?.[q.id];if(q.o.some(o=>o[0]===a))ans[q.id]=a;}
  if(Object.keys(ans).length!==ev.qs.length)throw bad('Réponds à toutes les questions.');
  return {ans};
 }
 const qual=uniq(data?.qual,id=>!!ev.by[id],ev.n);if(qual.length!==ev.n)throw bad('Choisis exactement '+ev.n+' noms.');
 let rank=[];if(ev.pre){rank=uniq(data?.rank,x=>qual.includes(x),ev.k);if(rank.length!==ev.k)throw bad('Classe ton podium de '+ev.k+' parmi tes choix.');}
 const bonus={};for(const [key] of ev.bonus)if(ev.by[data?.bonus?.[key]])bonus[key]=data.bonus[key];
 return {qual,rank,bonus,...(old?.second?{second:old.second}:{})};
}

function podPts(arr,r,v,ins,k){
 let p=0,inn=0,ex=0,miss=0;
 (arr||[]).forEach((x,i)=>{if(!x)return;if(ins.includes(x)){p+=v.in;inn++;}if(r[i]===x){ex++;if(i===0){p+=v.miss;miss=1;}else p+=v.exact;}});
 const perfect=k>=3&&r.filter(Boolean).length===k&&ex===k;if(perfect)p+=v.perfect;
 return {p,inn,ex,miss,perfect};
}
/** Points d'un pronostic. parts : détail lisible, miss : vainqueur trouvé (départage), hits : qualifiés/bonnes réponses. */
export function score(ev,p){
 const s=ev.results;
 if(!p)return {pts:0,miss:0,hits:0,parts:[]};
 if(ev.format==='q'){let pts=0,ok=0;for(const q of ev.qs){const a=s.ans[q.id];if(a&&p.ans?.[q.id]===a){pts+=q.pts;ok++;}}return {pts,miss:ok,hits:ok,parts:[[ok+'/'+ev.qs.length+' bonnes réponses',pts]]};}
 const mq=(p.qual||[]).slice(0,ev.n),hits=mq.filter(x=>s.qual.includes(x)).length,ins=[...new Set([...s.fin,...s.rank.filter(Boolean)])],found=hits+'/'+ev.n+' trouvés';
 if(ev.bareme==='potes'){
  const sec=(p.second||[]).slice(0,ev.k);let f=0,r=0,fid=0;
  sec.forEach((x,i)=>{if(!x)return;if(ins.includes(x))f+=mq.includes(x)?2:1;if(s.rank[i]===x)r+=rp(i);});
  for(const x of ins)if(mq.includes(x))fid++;
  return {pts:hits+f+r+fid,miss:s.rank[0]&&sec[0]===s.rank[0]?1:0,hits,parts:[[found,hits],['finalistes',f],['classement',r],['fidélité',fid]]};
 }
 if(ev.bareme==='express'){
  const f=(p.rank||[]).slice(0,ev.k).filter(x=>x&&ins.includes(x)).length*3,w=s.rank[0]&&(p.rank||[])[0]===s.rank[0]?10:0;
  return {pts:hits+f+w,miss:w?1:0,hits,parts:[[found,hits],['finalistes',f],['vainqueur',w]]};
 }
 const s12=stair(hits,ev.n),a=podPts(p.rank,s.rank,V1,ins,ev.k),b=ev.second?podPts(p.second,s.rank,V2,ins,ev.k):{p:0},useB=b.p>a.p,best=useB?b:a;
 let bpts=0;for(const [key,,v] of ev.bonus)if(p.bonus?.[key]&&s.bonus[key]===p.bonus[key])bpts+=v;
 return {pts:s12+best.p+bpts,miss:a.miss,hits,perfect:best.perfect,parts:[[found,s12],['podium via '+(useB?'2e chance':'prono d’avant'),best.p],['bonus',bpts]]};
}
export function maxPts(ev){
 if(ev.format==='q')return ev.qs.reduce((a,q)=>a+q.pts,0);
 const sumRp=Array.from({length:ev.k},(_,i)=>rp(i)).reduce((a,b)=>a+b,0);
 if(ev.bareme==='potes')return ev.n+3*ev.k+sumRp;
 if(ev.bareme==='express')return ev.n+3*ev.k+10;
 return stair(ev.n,ev.n)+ev.k*V1.in+(ev.k-1)*V1.exact+V1.miss+(ev.k>=3?V1.perfect:0)+ev.bonus.reduce((a,b)=>a+b[2],0);
}
/** Classement d'un événement. rows : [{id,nick,data}] ; data null si pas de prono. Égalité totale = ex æquo. */
export function leaderboard(ev,rows){
 const out=rows.map(x=>({...x,ready:!!x.data,...score(ev,x.data)}))
  .sort((a,b)=>b.ready-a.ready||b.pts-a.pts||b.miss-a.miss||b.hits-a.hits||a.nick.localeCompare(b.nick,'fr'));
 out.forEach((x,i)=>{const p=out[i-1];x.rank=p&&p.ready===x.ready&&p.pts===x.pts&&p.miss===x.miss&&p.hits===x.hits?p.rank:i+1;});
 return out;
}
/** Classement de saison : somme des points sur les événements qui ont des résultats. */
export function season(boards){
 const m={};let n=0;
 for(const {ev,rows} of boards){if(!hasRes(ev))continue;n++;
  rows.filter(r=>r.ready).forEach(r=>{const o=m[r.id]||(m[r.id]={id:r.id,nick:r.nick,pts:0,n:0,wins:0});o.pts+=r.pts;o.n++;if(r.rank===1&&r.pts>0)o.wins++;});}
 const rows=Object.values(m).sort((a,b)=>b.pts-a.pts||b.wins-a.wins||a.nick.localeCompare(b.nick,'fr'));
 rows.forEach((x,i)=>{const p=rows[i-1];x.rank=p&&p.pts===x.pts&&p.wins===x.wins?p.rank:i+1;});
 return {events:n,rows};
}
/** Vérifie un état de résultats posé par l'organisateur. */
export function checkResults(ev,r,phase){
 if(!PHASES[ev.format].includes(phase))throw bad('Étape inconnue.');
 if(phase==='second'&&!ev.second)throw bad('Pas de 2e étape avec ce barème.');
 return normResults(ev,r);
}
