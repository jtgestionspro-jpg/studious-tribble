import {MF,BAR,TEMPLATES,resolve,maxPts,stair,stairV,rp,V1,V2,isLocked,secOpen,SEC_MIN,hasRes,slug} from './game.mjs';
import {createCore} from './core.mjs';
import {memoryStore} from './memory.mjs';

/* ---------- Outils ---------- */
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HUES=['#002395','#e1000f','#3d63ff','#b8860b','#0b1640','#c2185b'];
const blank=k=>Array.from({length:k},()=>'');
const ini=n=>String(n||'?').trim().split(/[\s-]+/).filter(w=>/[\p{L}\p{N}]/u.test(w)).slice(0,2).map(w=>[...w.match(/[\p{L}\p{N}]/u)[0]][0]).join('').toUpperCase()||'?';
const hue=s=>{let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))>>>0;return HUES[h%HUES.length];};
const av=(name,key)=>'<span class="av" style="background:'+hue(key||name)+'">'+esc(ini(String(name||'').replace(/^Miss /,'')))+'</span>';
const pad=n=>String(n).padStart(2,'0');
const toLocal=ms=>{const d=new Date(ms);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());};
const fmtDate=ms=>new Date(ms).toLocaleString('fr-FR',{timeZone:'Europe/Paris',weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
const fmtShort=ms=>new Date(ms).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
// Session du compte sur cet appareil. Les places de l'ancienne version (sans compte) sont rattachées à la connexion.
const KEY='couronnes.session.v1',OLD='couronnes.rooms.2027',LAST='couronnes.last';
const store={get:k=>{try{return localStorage.getItem(k);}catch{return null;}},set:(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v);}catch{}}};
let session=/^[0-9a-f]{64}$/.test(store.get(KEY)||'')?store.get(KEY):'';
let me=null;

const S={gjob:0,token:'',lid:'',demo:null,bots:[],data:null,clientBase:0,view:null,draft:{qual:[],rank:[],bonus:{},ans:{}},dirty:false,editing:false,step:1,slot:0,q:'',onlyMine:false,mode:'list',
 adm:null,admDirty:false,sec:{rank:[],slot:0,dirty:false},season:false,ed:null,delAsk:null,busy:0,job:0,cur:'jouer'};
const now=()=>S.data?S.data.now+Math.max(0,Date.now()-S.clientBase):Date.now();
let alertTimer;
function say(t='',bad=false,keep=false){const a=$('#alert');a.textContent=t;a.hidden=!t;a.classList.toggle('bad',bad);clearTimeout(alertTimer);if(t)alertTimer=setTimeout(()=>{a.hidden=true;},keep?12000:5000);}

/* ---------- Échanges avec le serveur (ou l'essai local) ---------- */
async function call(method,action,body){
 if(S.demo){const r=await S.demo(method,action,body||{},S.token);if(r.status>=400)throw Object.assign(Error(r.data.error),{status:r.status});return r.data;}
 const q=method==='GET'&&body?.league?'?league='+encodeURIComponent(body.league):'';if(method==='GET')body=null;
 const r=await fetch('/api/'+action+q,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(S.token?{Authorization:'Bearer '+S.token}:{})},...(body?{body:JSON.stringify(body)}:{})});
 let d;try{d=await r.json();}catch{throw Error('Le jeu est momentanément indisponible.');}
 if(!r.ok)throw Object.assign(Error(d.error||'Le serveur ne répond pas.'),{status:r.status});return d;
}
async function refresh(){
 if(!S.token)return;const seq=S.job;
 const d=await call('GET','state',{league:S.lid});if(seq!==S.job)return;
 const before=E()?.id;S.data=d;S.clientBase=Date.now();
 if(!events().some(e=>e.id===S.view))S.view=null;
 if(E()?.id!==before){S.step=1;S.editing=false;S.sec={rank:[],slot:0,dirty:false};S.admDirty=false;}
 if(!S.dirty)loadDraft();if(!S.admDirty)loadAdm();
 render();
}
/** Envoie une action puis recharge la ligue. Renvoie true si tout s'est bien passé. */
async function act(method,action,body,ok){
 if(S.busy)return false;S.busy++;
 try{S.lastRes=await call(method,action,{...body,league:S.lid});await refresh();if(ok)say(ok);return true;}
 catch(e){say(e.message,true);if(e.status===409)await refresh().catch(()=>{});return false;}
 finally{S.busy--;}
}

/* ---------- Événements ---------- */
// Dans l'admin de l'appli, l'événement officiel suit toujours le parcours complet (tours 1 et 2), quelle que soit la règle de la ligue générale.
const events=()=>S.data?S.data.events.map(r=>{const e=resolve(r.global&&S.cur==='admin'&&S.data.me.owner?{...r,bareme:'potes'}:r);if(e)e.global=!!r.global;return e;}).filter(Boolean).sort((a,b)=>a.lockAt-b.lockAt):[];
function E(){const l=events();return l.find(e=>e.id===S.view)||l.find(e=>e.phase!=='done')||l[l.length-1]||null;}
const isSel=(ev=E())=>ev?.format==='sel';
const isAdmin=()=>S.data?.me.role==='admin';
const isOwner=()=>!!S.data?.me.owner;
/** Un événement du catalogue se gère par le site ; un événement de ligue, par son organisateur. */
const canManage=(ev=E())=>!!ev&&(ev.global?isOwner():isAdmin());
const canAdmin=()=>isAdmin()||isOwner();
const nm=(id,ev=E())=>ev?.by?.[id]?.[2]||'?';
const label=(id,ev=E())=>ev.by[id]?ev.by[id][2]+(ev.by[id][1]&&!ev.by[id][2].includes(ev.by[id][1])?' ('+ev.by[id][1]+')':''):'—';
/** Sous-titre d'une candidate : sa région, sauf si son nom est déjà « Miss + région ». */
const sub=(c)=>c&&c[1]&&!String(c[2]).includes(c[1])?c[1]:'';
const first=(id,ev=E())=>{const n=nm(id,ev);return /^Miss /.test(n)?n.slice(5):n.split(' ')[0];};
const mine=(ev=E())=>ev?S.data.mine[ev.id]:null;
const board=(ev=E())=>ev?S.data.boards[ev.id]||[]:[];
const locked=(ev=E())=>!ev||isLocked(ev,now());
const secShown=()=>isSel()&&E().second&&(secOpen(E(),now())||(E().results.qual.length===E().n&&locked()));
const canEdit=()=>!!E()&&!locked();
function loadDraft(){
 const ev=E();if(!ev)return;const p=mine(ev);
 S.draft={qual:[...(p?.qual||[])],rank:isSel(ev)?Array.from({length:ev.k},(_,i)=>(p?.rank||[])[i]||''):[],bonus:{...(p?.bonus||{})},ans:{...(p?.ans||{})}};
 S.dirty=false;if(!p)S.editing=true;S.slot=Math.max(0,S.draft.rank.findIndex(x=>!x));S.order=null;
}
function loadAdm(){const ev=E();if(!ev||!isSel(ev)){S.adm=null;return;}const r=ev.results;S.adm={qual:[...r.qual],rank:Array.from({length:ev.k},(_,i)=>r.rank[i]||''),bonus:{...r.bonus}};}
function setView(id){S.view=id;$('#r-msg').textContent='';$('#amsg').textContent='';S.step=1;S.editing=false;S.sec={rank:[],slot:0,dirty:false};S.admDirty=false;S.q='';$('#q').value='';S.onlyMine=false;loadDraft();loadAdm();route();render();}

/* ---------- En-tête et ligue ---------- */
function renderHead(){
 const ev=E(),l=events();
 $('#herocta').hidden=!!S.data||!!me;document.body.classList.toggle('land',!S.data&&!me);
 if(!S.data){$('#kick').textContent='LE JEU DE PRONOS ENTRE POTES · GRATUIT';
  $('#evname').innerHTML=me?'Bonjour '+esc(me.account.first)+'&nbsp;! <span>Prêt à jouer ?</span>':'Tes pronos.<br>Tes potes.<br><span>Ta couronne.</span>';
  const d=(MF.startAt||MF.lockAt)-Date.now();$('#cd').innerHTML=d>0?'<b>'+Math.floor(d/864e5)+'<small>jours</small></b><b>'+Math.floor(d%864e5/36e5)+'<small>heures</small></b><b>'+Math.floor(d%36e5/6e4)+'<small>min</small></b><b>'+Math.floor(d%6e4/1e3)+'<small>sec</small></b><span class="cdl">avant Miss France 2027</span>':'';
  return;}
 const pub=!!S.data.league.public;
 $('#lmode').textContent=S.demo?'ESSAI LOCAL · RÉSULTATS FICTIFS':(pub?'🌍 OUVERT À TOUS · ':S.data.league.open?'🔓 LIGUE OUVERTE · ':'LIGUE SUR INVITATION · ')+S.data.players+' joueur'+(S.data.players>1?'s':'');
 $('#lname').textContent=pub?'🌍 '+S.data.league.name+(BAR[S.data.league.bareme]?' · '+BAR[S.data.league.bareme].name:''):S.data.league.name;
 $('#pubsw').hidden=true;if(false)$('#pubsw').innerHTML='<span>Changer de règle :</span>'+me.publics.map(p=>'<button type="button" data-pubid="'+esc(p.id)+'" aria-pressed="'+(p.id===S.lid)+'">Règle '+p.rule+'</button>').join('');
 $('#lrule').hidden=true;{const b=$('#lrulebar'),k=ev&&isSel(ev)?ev.bareme:'',kk=k+(ev?ev.lockAt:'');if(b.dataset.k!==kk){b.dataset.k=kk;b.innerHTML=k?ruleX(k,{link:true,lim:hhmm(ev.lockAt)}):'';}b.hidden=!k;}$('#lme').textContent=S.data.me.nick+(isAdmin()?' · organisation':' · joueur');
 $('#share').hidden=!!S.demo||pub;$('#copy').hidden=true;$('#chatfab').hidden=S.cur==='salon'||S.cur==='admin';
 if(!ev){$('#kick').textContent=S.data.league.name.toUpperCase();$('#evname').textContent='Pas encore d’événement';$('#cd').innerHTML='';}
 else{
  $('#kick').textContent=ev.kick||('PRONOS JUSQU’AU '+fmtDate(ev.lockAt).toUpperCase());
  const m=ev.name.match(/^(.*?)\s*(\d{4})$/);$('#evname').innerHTML=m&&m[1]?esc(m[1])+' <span>'+esc(m[2])+'</span>':esc(ev.name);
  document.title=ev.name+' · Qui l’emporte ?';
 }
 const bar=$('#evbar');bar.hidden=true;
 bar.innerHTML=l.map(e=>{const star=e.global?'⭐ ':'',tag=e.phase==='done'?'terminé':locked(e)?'en cours':'ouvert';return '<button type="button" data-ev="'+esc(e.id)+'" aria-pressed="'+(e.id===ev?.id)+'">'+star+esc(e.name)+'<small>'+tag+'</small></button>';}).join('');
 const tb=$('#tickbox');tb.hidden=true;
 if(ev?.facts&&tb.dataset.ev!==ev.id){tb.dataset.ev=ev.id;const t=ev.facts.map(f=>'<em>LE SAVIEZ-VOUS</em>'+esc(f)).join('');$('#tick').innerHTML=t+t;}
 $('#tab-soiree').hidden=true;$('#rules-mf').hidden=ev?.ref!==MF.id;$('#tab-admin').hidden=!canAdmin();$('#tab-admin-l').textContent=isOwner()?'👑 Admin':'Réglages';// Onglet de ligue : seulement pour le créateur de la ligue (Réglages). L'admin de l'appli passe par 👑 Admin en bas à droite.
 $('#lt-admin').hidden=!(isAdmin()||(isOwner()&&S.cur==='admin'));$('#lt-admin').textContent=isAdmin()?'⚙️ Réglages':'👑 Admin';$('#gnav').hidden=!me||!!S.demo;if(S.data&&!S.demo)homeMark('mine');
 cd();renderChrono();renderSwitch();
}
/** Sélecteur pour passer d'une ligue à l'autre sans revenir à l'accueil. */
function renderSwitch(){
 const box=$('#lswbox'),l=me?[...(me.publics||[]).map(p=>({id:p.id,name:'🌍 Publique · Règle '+p.rule})),...me.leagues]:[];box.hidden=true;return;
 $('#lswitch').innerHTML=l.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===S.lid?' selected':'')+'>'+esc(x.name)+'</option>').join('');
}
const clock2=ms=>{const t=Math.max(0,Math.floor(ms/1000)),h=Math.floor(t/3600),m=Math.floor(t%3600/60),x=t%60;return (h?h+':'+pad(m):m)+':'+pad(x);};
const hhmm=ms=>new Date(ms).toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'}).replace(':',' h ');
/** Chrono des choix : visible dans les 6 dernières heures, à la seconde près. */
function renderChrono(){
 const ev=E(),box=$('#chrono');if(!box)return;
 if(!ev||ev.phase!=='open'){box.hidden=true;return;}
 const d=ev.lockAt-now();if(d<=0||d>6*36e5){box.hidden=true;return;}
 const what=isSel(ev)?'tes '+ev.n:'tes réponses',done=!!mine(ev);
 box.hidden=false;box.classList.toggle('hot',d<10*60e3);
 const live=ev.ref&&ev.bareme==='potes';box.innerHTML='<span class="ic" aria-hidden="true">⏱</span><div><small>'+(live?'Tour 1 · annonce des '+ev.n+' prévue à '+hhmm(ev.lockAt)+' : '+(done?'tu peux encore changer tes '+ev.n:'valide tes '+ev.n)+' jusque-là':(done?'Tu peux encore changer '+what:'Valide '+what)+' jusqu’à '+hhmm(ev.lockAt))+'</small><b>'+clock2(d)+'</b></div>'+(done?'<span class="ok">✓ validé</span>':'');
}
function cd(){
 const ev=E();if(!ev){$('#cd').innerHTML='';return;}
 const d=ev.lockAt-now();
 if(d<=0||ev.phase!=='open'){$('#cd').innerHTML='<b>'+(ev.phase==='done'?'Terminé':'C’est parti !')+'</b>';return;}
 if(d<36e5){$('#cd').innerHTML='<b>'+clock2(d)+'<small>avant la fin des choix</small></b>';return;}
 const j=Math.floor(d/864e5),h=Math.floor(d%864e5/36e5),m=Math.floor(d%36e5/6e4);
 $('#cd').innerHTML='<b>'+j+'<small>jours</small></b><b>'+h+'<small>heures</small></b><b>'+m+'<small>min</small></b>';
}

/* ---------- Mon prono ---------- */
const stepNames=()=>isSel()?(E().pre?['Tes '+E().n,'Ton podium']:['Tes '+E().n]):['Tes pronos'];
const lastStep=()=>stepNames().length;
function renderSteps(){
 const ev=E(),names=stepNames(),d=S.draft;if(S.step>names.length)S.step=names.length;
 $('#steps').hidden=names.length<2;
 $('#steps').innerHTML=names.map((n,i)=>{const k=i+1,done=isSel()?(k===1?d.qual.length===ev.n:d.rank.every(Boolean)):ev.qs.every(q=>d.ans[q.id]);
  return '<button type="button" data-step="'+k+'" aria-current="'+(S.step===k?'step':'false')+'" class="'+(done?'done':'')+'">'+k+' · '+esc(n)+'</button>';}).join('');
 $('#st2').hidden=!(isSel()&&S.step===1);$('#st3').hidden=!(isSel()&&S.step===2);$('#stq').hidden=isSel();
}
function slide([id,reg,name,f],k,n,dis,ev){
 const sel=S.draft.qual.includes(id),fi=f||'',age=(fi.match(/^(\d+) ans, /)||[])[1],txt=fi.replace(/^\d+ ans, /,'');
 return '<article class="sl'+(sel?' sel':'')+'" data-slide="'+esc(id)+'" style="--h:'+hue(id)+'"><div class="stage"><span class="mono">'+esc(ini(name))+'</span><span class="sash">'+esc(((ev.sash||'')+(reg||name)).toUpperCase())+'</span>'+(sel?'<span class="badge">✓ Dans tes '+ev.n+'</span>':'')+'<span class="num">'+(k+1)+' / '+n+'</span></div>'+
  '<div class="info"><h3>'+esc(name)+'</h3><div class="meta">'+(age?age+' ans · ':'')+esc(reg||'')+'</div>'+(txt?'<p>'+esc(txt.charAt(0).toUpperCase()+txt.slice(1))+'</p>':'')+
  '<div class="sbtn"><button type="button" class="btn'+(sel?' ghost':'')+'" data-pick="'+esc(id)+'"'+(dis?' disabled':'')+'>'+(sel?'Retirer':'Je qualifie')+'</button></div>'+(ev.link?'<a class="ph" href="'+esc(ev.link)+'" target="_blank" rel="noopener">Voir sa photo officielle ↗</a>':'')+'</div></article>';
}
function curIdx(){const r=$('#run'),s=r.querySelector('.sl');return s?Math.round(r.scrollLeft/(s.offsetWidth+12)):0;}
function updCount(){const n=$('#run').querySelectorAll('.sl').length;$('#rcount').textContent=n?Math.min(curIdx()+1,n)+' / '+n:'';}
function goSlide(i){const r=$('#run'),s=r.querySelectorAll('.sl');if(!s.length)return;i=Math.max(0,Math.min(s.length-1,i));r.scrollTo({left:i*(s[0].offsetWidth+12),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
/* ---------- 📝 Mon classement : la liste à classer de haut en bas ---------- */
const ORDK=ev=>'couronnes.order.'+ev.id;
/** Ordre complet des candidates : mes choix d'abord (dans mon ordre), puis le reste de mon bloc-notes. */
function ensureOrder(ev){
 if(S.order&&S.order.length===ev.cands.length)return S.order;
 const all=ev.cands.map(c=>c[0]),q=S.draft.qual.filter(id=>all.includes(id)),saved=(()=>{try{return JSON.parse(store.get(ORDK(ev))||'[]');}catch{return [];}})().filter(id=>all.includes(id)&&!q.includes(id));
 return S.order=[...q,...saved,...all.filter(id=>!q.includes(id)&&!saved.includes(id))];
}
function rankList(ids,ev,{cut,gold,dis,key,goldTxt,cutTxt='À partir d’ici : éliminées',restTxt='Qualifiées',mark=null}){
 const row=(id,i)=>(i===cut?'<li class="rcut">✂️ '+cutTxt+'</li>':'')+(i===0&&gold?'<li class="rtag gold">'+goldTxt+'</li>':'')+(i===gold&&gold?'<li class="rtag">'+restTxt+'</li>':'')+
  '<li class="rrow '+(i<gold?'gold':i<cut?(mark?'s2':'in'):'out')+(mark?(mark.has(id)?' mine':' notmine'):'')+'" data-rid="'+esc(id)+'"><span class="rh" aria-hidden="true"'+(dis?' hidden':'')+'>⠿</span><em>'+(i+1)+'</em>'+av(nm(id,ev),id)+'<span class="rn"><b>'+esc(nm(id,ev))+'</b>'+(sub(ev.by[id])?'<small>'+esc(sub(ev.by[id]))+'</small>':'')+(mark?'<span class="rmk">'+(mark.has(id)?'✓ dans tes 12':'pas dans tes 12')+'</span>':'')+'</span>'+
  (dis?'':'<span class="rbt"><button type="button" class="rmv" data-rmv="'+key+'|'+esc(id)+'|-1" aria-label="Monter"'+(i===0?' disabled':'')+'>▲</button><button type="button" class="rmv" data-rmv="'+key+'|'+esc(id)+'|1" aria-label="Descendre"'+(i===ids.length-1?' disabled':'')+'>▼</button>'+(cut&&cut<ids.length?(i<cut?'<button type="button" class="rx rxout" data-rto="'+key+'|'+esc(id)+'|'+cut+'" aria-label="Sortir de mes '+cut+'" title="Sortir de mes '+cut+'">✕</button>':'<button type="button" class="rx rxin" data-rto="'+key+'|'+esc(id)+'|'+(cut-1)+'" aria-label="Mettre dans mes '+cut+'" title="Mettre dans mes '+cut+'">＋</button>'):'')+'</span>')+'</li>';
 return '<ol class="rlist" data-rl="'+key+'"'+(dis?' data-dis="1"':'')+'>'+ids.map(row).join('')+'</ol>';
}
function moveIn(key,id,to){
 if(key==='hq'||key==='hs'){const H=S.hm;if(!H)return;const a=key==='hs'?H.sorder:H.order,f=a.indexOf(id);if(f<0)return;to=Math.max(0,Math.min(a.length-1,to));if(to===f)return;a.splice(f,1);a.splice(to,0,id);if(key==='hq')store.set(H.ok,JSON.stringify(a));H.dirty=true;renderHomeMiss();return;}
 const ev=E();if(!ev)return;const arr=key==='s'?S.sec.order:ensureOrder(ev);if(!arr)return;
 const from=arr.indexOf(id);if(from<0)return;to=Math.max(0,Math.min(arr.length-1,to));if(to===from)return;
 arr.splice(from,1);arr.splice(to,0,id);
 if(key==='s'){S.sec.rank=arr.slice(0,ev.k);S.sec.dirty=true;renderSec();return;}
 S.draft.qual=arr.slice(0,ev.n);if(ev.pre)S.draft.rank=arr.slice(0,ev.k);
 store.set(ORDK(ev),JSON.stringify(arr));S.dirty=true;S.editing=true;renderPlay();
}
function renderList(ev,dis){
 const o=ensureOrder(ev);
 // La liste fait le prono : les 12 premières sont mes qualifiées (et mes 5 premières, mon podium en Express).
 if(!dis&&S.draft.qual.join()!==o.slice(0,ev.n).join()){S.draft.qual=o.slice(0,ev.n);if(ev.pre)S.draft.rank=o.slice(0,ev.k);S.dirty=true;S.editing=true;}
 $('#rlistbox').innerHTML='<p class="rhelp">'+(dis?'Ton classement est figé.':'Glisse les noms avec <b>⠿</b> ou utilise <b>▲ ▼</b>. Les <b>'+ev.n+' premières</b> sont tes qualifiées, à partir de la '+(ev.n+1)+'e c’est éliminé.')+(ev.pre?' Tes <b>'+ev.k+' premières</b> forment ton podium (dans l’ordre).':' L’ordre dans tes '+ev.n+' compte pour te souvenir, pas pour les points du tour 1.')+'</p>'+
  rankList(o,ev,{cut:ev.n,gold:ev.pre?ev.k:0,dis,key:'q',goldTxt:'👑 Ton podium'});
}
function renderGrid(){
 const ev=E();if(!isSel(ev))return;
 const dis=!canEdit(),q=S.q.toLowerCase(),grid=S.mode==='grid',d=S.draft;
 $('#st2-ask').textContent=ev.ask;$('#q').placeholder=ev.search;
 const ph=$('#photos');ph.hidden=!ev.link;if(ev.link){ph.href=ev.link;ph.textContent=ev.linkTxt;}
 const list=ev.cands.filter(c=>(!S.onlyMine||d.qual.includes(c[0]))&&(!q||((c[1]||'')+' '+c[2]).toLowerCase().includes(q)));
 const lst=S.mode==='list';
 document.querySelectorAll('[data-vmode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vmode===S.mode)));
 $('#rlistbox').hidden=!lst;$('#q').hidden=lst;$('#mine').hidden=lst;$('#tray').hidden=lst;
 if(lst){$('#runbox').hidden=true;$('#g-play').hidden=true;renderList(ev,dis);return;}
 $('#runbox').hidden=grid;$('#g-play').hidden=!grid;
 if(grid)$('#g-play').innerHTML=list.length?list.map(([id,reg,name,f])=>'<button type="button" class="card" data-pick="'+esc(id)+'" aria-pressed="'+d.qual.includes(id)+'"'+(dis?' disabled':'')+'>'+av(name,id)+'<span><b>'+esc(name)+'</b><small>'+esc(sub([id,reg,name]))+'</small>'+(f?'<i>'+esc(f)+'</i>':'')+'</span><span class="ck">'+(d.qual.includes(id)?'✓':'')+'</span></button>').join(''):'<div class="empty">Personne ne correspond.</div>';
 else{const r=$('#run'),sl=r.scrollLeft;r.innerHTML=list.length?list.map((c,k)=>slide(c,k,list.length,dis,ev)).join(''):'<div class="empty" style="flex:1">Personne ne correspond.</div>';r.scrollLeft=sl;updCount();}
 $('#tray').innerHTML=d.qual.length?d.qual.map(id=>'<button type="button" data-jump="'+esc(id)+'" aria-label="'+esc(nm(id,ev))+'">'+av(nm(id,ev),id)+'</button>').join(''):'<span class="mute">Tes choix apparaîtront ici.</span>';
 $('#mine').setAttribute('aria-pressed',String(S.onlyMine));
}
function renderPod(){
 const ev=E();if(!isSel(ev)||!ev.pre)return;
 const dis=!canEdit(),t5=S.draft.rank;
 $('#pod').innerHTML=ev.slots.map((s,i)=>{const id=t5[i];return '<button type="button" class="slot'+(i===S.slot&&!dis?' on':'')+(id?' full':'')+'" data-slot="'+i+'"'+(dis?' disabled':'')+'><span class="n">'+(i===0?'♛':i+1)+'</span><span><span>'+esc(s)+'</span><b>'+(id?esc(nm(id,ev)):'À choisir')+'</b></span>'+(id&&!dis?'<span class="mute">✕</span>':'<span></span>')+'</button>';}).join('');
 $('#chips').innerHTML=dis?'':S.draft.qual.map(id=>'<button type="button" class="chip'+(t5.includes(id)?' used':'')+'" data-chip="'+esc(id)+'">'+av(nm(id,ev),id)+esc(nm(id,ev))+'</button>').join('');
 $('#bonbox').hidden=!ev.bonus.length;
 $('#bon').innerHTML=ev.bonus.map(([k,t,v])=>'<label class="bon"><b>'+esc(t)+'<em>+'+v+' pts</em></b><select data-bonus="'+k+'"'+(dis?' disabled':'')+'>'+opts(S.draft.bonus?.[k],ev)+'</select></label>').join('');
}
function opts(sel,ev=E()){return '<option value="">— Je passe —</option>'+[...ev.cands].sort((a,b)=>(a[1]||a[2]).localeCompare(b[1]||b[2],'fr')).map(c=>'<option value="'+esc(c[0])+'"'+(sel===c[0]?' selected':'')+'>'+(c[1]?esc(c[1])+' · ':'')+esc(c[2])+'</option>').join('');}
function renderQs(){
 const ev=E();if(isSel(ev))return;const dis=!canEdit();
 $('#qlist').innerHTML=ev.qs.map(q=>'<div class="bon"><b>'+esc(q.t)+'<em>+'+q.pts+' pt'+(q.pts>1?'s':'')+'</em></b><div class="opts">'+q.o.map(([oid,t])=>'<button type="button" class="pill" data-ans="'+esc(q.id)+'|'+esc(oid)+'" aria-pressed="'+(S.draft.ans[q.id]===oid)+'"'+(dis?' disabled':'')+'>'+esc(t)+'</button>').join('')+'</div></div>').join('');
}
function renderSec(){
 const box=$('#sec');box.hidden=!secShown();if(box.hidden)return;
 const ev=E(),r=ev.results,ed=secOpen(ev,now()),p=mine(ev),pt=ev.bareme==='potes';
 if(!S.sec.dirty){const sv0=(p?.second||[]).filter(x=>r.qual.includes(x)),pq=(p?.qual||[]).filter(x=>r.qual.includes(x)&&!sv0.includes(x));S.sec.order=sv0.length===ev.k?[...sv0]:[...sv0,...pq,...r.qual.filter(x=>!sv0.includes(x)&&!pq.includes(x))];S.sec.rank=S.sec.order.slice(0,ev.k);S.sec.slot=0;}
 const lost=(p?.rank||[]).filter(x=>x&&!r.qual.includes(x)).length;
 $('#sec-tag').textContent=pt?'ÉTAPE 2':'2e CHANCE';
 $('#sec-title').textContent=ed?'Les '+ev.n+' sont tombés !':pt?'Finalistes enregistrés':'2e chance fermée';
 $('#sec-txt').textContent=pt?(ed?'Choisis tes '+ev.k+' finalistes parmi les vrais '+ev.qual+', directement dans l’ordre. Chaque finaliste trouvé rapporte 2 pts s’il était dans ta liste de départ, 1 sinon, puis '+Array.from({length:ev.k},(_,i)=>rp(i)).join(', ')+' pts pour chaque place exacte. Bonus : +1 par finaliste déjà dans tes 12. '+(r.secUntil?'⏳ Ça ferme à '+hhmm(r.secUntil)+' ('+SEC_MIN+' min après l’annonce des 12).':'Ça ferme '+SEC_MIN+' min après l’annonce des 12.'):'C’est fermé. Ta liste est enregistrée, place au suspense.')
  :ed?(lost?'Aïe, '+lost+(lost>1?' noms de ton podium sont éliminés. ':' nom de ton podium est éliminé. '):'')+'Refais ton podium avec les vrais '+ev.qual+'. Ça rapporte moitié moins que ton prono d’avant, et on garde ton meilleur des deux.':'Tes deux podiums sont enregistrés, on garde le meilleur.';
 if(ed&&pt)$('#sec-txt').textContent='⚠️ À METTRE DANS L’ORDRE : 1re = Miss France, puis 2e, 3e, 4e, 5e. '+((p?.second||[]).filter(x=>r.qual.includes(x)).length===ev.k?'🔒 Tu as déjà validé tes '+ev.k+' : tu peux seulement changer leur ordre. ':'')+$('#sec-txt').textContent;
 const t5=S.sec.rank;
 const mk=new Set(p?.qual||[]),hit=r.qual.filter(x=>mk.has(x)).length;
 $('#slist').innerHTML='<p class="rhelp">'+(p?.qual?.length?'Tu avais trouvé <b>'+hit+' / '+r.qual.length+'</b> : <span style="color:#22a55a;font-weight:800">en vert</span> celles qui étaient dans tes 12, <span style="color:#6b7080;font-weight:800">en gris</span> les autres. ':'')+(ed?'Classe-les de 1 à '+r.qual.length+' (⠿ ou ▲ ▼) : tes <b>'+ev.k+' premières</b> sont tes finalistes, dans l’ordre.':'')+'</p>'+rankList(S.sec.order||[],ev,{cut:r.qual.length,gold:ev.k,dis:!ed,key:'s',goldTxt:'👑 Ton top '+ev.k+' (finalistes, dans l’ordre)',restTxt:'La suite de ton classement',mark:p?.qual?.length?mk:null});
 if(S.sec.order?.length)return renderSecBtn(ev,ed,p,pt,t5);
 $('#spod').innerHTML=ev.slots.map((sl,i)=>{const id=t5[i];return '<button type="button" class="slot'+(ed&&i===S.sec.slot?' on':'')+(id?' full':'')+'" data-sslot="'+i+'"'+(ed?'':' disabled')+'><span class="n">'+(i===0?'♛':i+1)+'</span><span><span>'+esc(sl)+'</span><b>'+(id?esc(nm(id,ev)):'À choisir')+'</b></span><span></span></button>';}).join('');
 $('#schips').innerHTML=ed?r.qual.map(id=>'<button type="button" class="chip'+(t5.includes(id)?' used':'')+'" data-schip="'+esc(id)+'">'+av(nm(id,ev),id)+esc(nm(id,ev))+'</button>').join(''):'';
 renderSecBtn(ev,ed,p,pt,t5);
}
function renderSecBtn(ev,ed,p,pt,t5){
 $('#spod').innerHTML='';$('#schips').innerHTML='';
 const sv=$('#sec-save'),done=!S.sec.dirty&&!!p?.second;sv.hidden=!ed;sv.disabled=t5.filter(Boolean).length!==ev.k||done;
 sv.textContent=done?(pt?'Finalistes validés ✓':'2e chance validée ✓'):(pt?'Valider mes finalistes':'Valider ma 2e chance');
}
function renderRecap(){
 const ev=E(),p=mine(ev),show=!!p&&!S.dirty&&!S.editing&&(p.qual?.length||p.ans);
 $('#recap').hidden=!show;$('#play').hidden=!!show;if(!show)return;
 const lk=locked();$('#rc-state').className=lk?'lock':'';$('#rc-state').textContent=lk?'Figé 🔒':'Modifiable jusqu’au '+fmtDate(ev.lockAt);
 if(isSel(ev)){
  const arr=ev.pre?(p.rank||[]):(p.second||[]);
  $('#rc-pod').innerHTML=arr.map((id,i)=>id?'<div class="rcrow"><em>'+(i===0?'♛':i+1)+'</em>'+av(nm(id,ev),id)+'<span><small>'+esc(ev.slots[i]||'')+'</small><b>'+esc(nm(id,ev))+'</b></span></div>':'').join('');
  $('#rc-12h').hidden=false;$('#rc-12h').textContent='Mes '+ev.n+' '+ev.qual;
  $('#rc-12').innerHTML=(p.qual||[]).map(id=>'<div>'+av(nm(id,ev),id)+esc(first(id,ev))+'</div>').join('');
  const bon=ev.bonus.filter(([k])=>p.bonus?.[k]);
  $('#rc-bon').innerHTML=bon.length?'<div class="rcb">'+bon.map(([k,t,v])=>'<div><b>'+esc(t)+'</b> : '+esc(nm(p.bonus[k],ev))+' <span class="mute">(+'+v+')</span></div>').join('')+'</div>':'';
 }else{
  $('#rc-pod').innerHTML='';$('#rc-12h').hidden=true;$('#rc-12').innerHTML='';
  $('#rc-bon').innerHTML='<div class="rcb">'+ev.qs.map(q=>{const o=q.o.find(x=>x[0]===p.ans?.[q.id]);return '<div><b>'+esc(q.t)+'</b> : '+(o?esc(o[1]):'<span class="mute">pas répondu</span>')+' <span class="mute">(+'+q.pts+')</span></div>';}).join('')+'</div>';
 }
 $('#rc-act').hidden=lk;
}
/** Mes autres ligues qui jouent le même événement officiel (Miss France) : ligue générale + ligues privées. */
/** Mes autres parties de la même règle (Règle 1 avec Règle 1, Express avec Express) : c'est là que le prono est recopié. */
const ruleName=b=>b==='express'?'Règle 2':'Règle 1';
const sameRule=(b,except)=>me?[...(me.publics||[]).filter(p=>p.bareme===b&&(p.id===me.public?.id||(me.pubs||[]).includes(p.id))).map(p=>p.id),...(me.leagues||[]).filter(l=>(l.bareme||'potes')===b).map(l=>l.id)].filter((id,i,a)=>id!==except&&a.indexOf(id)===i):[];
const otherLeagues=ev=>ev?.global&&me&&!S.demo?sameRule(ev.bareme,S.lid):[];
const ALLK='couronnes.allpick',allOn=()=>store.get(ALLK)!=='0';
function renderAll(box,ev){const o=otherLeagues(ev);box.hidden=!o.length;if(!o.length)return;box.querySelector('.allin').checked=allOn();box.querySelector('.alln').textContent=(o.length===1?'mon autre partie ':'mes '+o.length+' autres parties ')+ruleName(ev.bareme);}
/** Message après un enregistrement « toutes mes ligues » (la recopie est faite par le serveur). */
function allMsg(){const r=S.lastRes;if(!r||r.copied===undefined)return '';return ' Recopié dans '+r.copied+' autre'+(r.copied>1?'s':'')+' ligue'+(r.copied>1?'s':'')+'.'+(r.failed?.length?' Pas possible dans : '+r.failed.join(', ')+' (fermé).':'')+(r.incomplete?.length?' Dans '+r.incomplete.join(', ')+' (Express), il faut aussi ton top 5 : va le faire dans cette ligue.':'');}
const wantAll=ev=>allOn()&&otherLeagues(ev).length>0;
document.addEventListener('change',e=>{if(e.target.id==='hm-all')renderHomeMiss();if(e.target.classList?.contains('allin')){store.set(ALLK,e.target.checked?'1':'0');document.querySelectorAll('.allin').forEach(x=>x.checked=e.target.checked);}});
const draftOk=()=>{const ev=E(),d=S.draft;return isSel(ev)?d.qual.length===ev.n&&(!ev.pre||d.rank.every(Boolean)):ev.qs.every(q=>d.ans[q.id]);};
function renderBar(){
 const ev=E(),d=S.draft,p=$('#prog'),nx=$('#next'),L=lastStep();
 $('#act').hidden=locked();$('#prev').style.visibility=S.step>1?'visible':'hidden';
 if(S.step<L){$('#allck').hidden=true;const n=d.qual.length;p.innerHTML=n+' / '+ev.n+'<small>'+(n<ev.n?'Encore '+(ev.n-n)+' à choisir':'Parfait, c’est complet')+'</small>';nx.textContent='Suivant';nx.disabled=n!==ev.n;return;}
 const saved=!S.dirty&&mine(ev),cnt=isSel(ev)?(ev.pre?d.rank.filter(Boolean).length+' / '+ev.k:d.qual.length+' / '+ev.n):ev.qs.filter(q=>d.ans[q.id]).length+' / '+ev.qs.length;
 p.innerHTML=(saved?'Prono enregistré ✓':cnt)+'<small>'+(saved?'Modifiable jusqu’à la clôture':'Plus qu’à valider')+'</small>';
 nx.textContent=saved?'C’est validé':'Valider';nx.disabled=!canEdit()||!draftOk()||!!saved;
 const ab=$('#allck');if(saved)ab.hidden=true;else renderAll(ab,ev);
}
function renderPlay(){
 const ev=E();$('#noev').hidden=!!ev;
 if(!ev){$('#noev').textContent='Pas d’événement en ce moment. Les prochains arrivent bientôt !';['#sec','#recap','#play'].forEach(s=>$(s).hidden=true);return;}
 $('#play-intro').textContent=locked()&&!mine(ev)?'Les pronos sont fermés pour cet événement. Direction le classement !':'';
 renderSec();
 if(locked()&&!mine(ev)){$('#recap').hidden=true;$('#play').hidden=false;['#steps','#st2','#st3','#stq','#act'].forEach(s=>$(s).hidden=true);return;}
 renderSteps();renderGrid();renderPod();renderQs();renderBar();renderRecap();
}

/* ---------- Classement ---------- */
/* Aperçu du classement directement dans l'onglet Prono. */
function renderMini(){
 const box=$('#minib'),ev=E();if(!box)return;if(!ev){box.hidden=true;return;}
 const rows=board(ev),res=hasRes(ev),meId=S.data.me.id,mi=rows.findIndex(x=>x.id===meId),ready=rows.filter(x=>x.ready).length;
 const line=(x,i)=>'<li class="'+(x.id===meId?'me':'')+'"><span class="mrk">'+(res&&x.ready?(i<3?['🥇','🥈','🥉'][i]:x.rank):'•')+'</span><span class="mnm">'+esc(x.nick)+(x.id===meId?' (toi)':'')+'</span><span class="mpt">'+(res&&x.ready?x.pts+' pts':x.ready?'✓ prono validé':'⏳ pas de prono')+'</span></li>';
 const top=rows.slice(0,5).map(line).join('')+(mi>=5?'<li class="gap">…</li>'+line(rows[mi],mi):'');
 box.hidden=false;box.innerHTML='<div class="mbh"><b>🏆 Classement</b><span class="mute">'+rows.length+' joueur'+(rows.length>1?'s':'')+' · '+ready+' prono'+(ready>1?'s':'')+' validé'+(ready>1?'s':'')+'</span></div>'+(res?'':'<p class="mute mbn">Les points s’affichent dès les premiers résultats.</p>')+'<ol>'+top+'</ol><a href="#classement" class="mbl">Voir tout le classement →</a>';
}
function renderBoard(){
 $('#seg').hidden=true;S.season=false;
 document.querySelectorAll('[data-season]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.season===+S.season)));
 if(S.season||!E()){
  const {events:n,rows}=S.data.season;
  $('#lb-sub').textContent=n?'Cumul de '+n+' événement'+(n>1?'s':'')+' avec résultats · '+rows.length+' joueur'+(rows.length>1?'s':''):'Aucun résultat pour l’instant : la saison démarre au premier direct.';
  $('#podium').innerHTML=rows.length?'<div class="podium">'+rows.slice(0,3).map((x,i)=>'<div class="p'+(i+1)+'">'+av(x.nick,x.id)+'<b>'+esc(x.nick)+'</b><span class="blk">'+x.pts+'</span></div>').join('')+'</div>':'';
  $('#res').innerHTML='<b>Événements comptés</b><ol>'+(events().filter(hasRes).map(e=>'<li>'+esc(e.name)+(e.phase==='done'?'':' <span class="mute">· en cours</span>')+'</li>').join('')||'<li class="mute">aucun</li>')+'</ol>';
  $('#lb').innerHTML=rows.map(x=>'<li class="row"><div class="top"><span class="rk">'+x.rank+'</span>'+av(x.nick,x.id)+'<div><div class="nm">'+esc(x.nick)+'</div><div class="sub">'+x.n+' événement'+(x.n>1?'s':'')+(x.wins?' · '+x.wins+' victoire'+(x.wins>1?'s':''):'')+'</div></div><span class="pts">'+x.pts+'<small>pts</small></span></div></li>').join('');
  return;
 }
 const ev=E(),r=ev.results,res=hasRes(ev),rows=board(ev);
 const ready=rows.filter(x=>x.ready).length,t2=isSel(ev)&&ev.second&&r.qual.length===ev.n,nsec=rows.filter(x=>x.sec).length;
 $('#lb-sub').textContent=(S.data.players||rows.length)+' joueur'+((S.data.players||rows.length)>1?'s':'')+' dans la ligue · '+ready+' prono'+(ready>1?'s':'')+' validé'+(ready>1?'s':'')+(res?' · points en direct':locked(ev)?' · pronos dévoilés':' · pronos dévoilés à '+hhmm(ev.lockAt))+(t2?' · top 5 validé : '+nsec+'/'+rows.length:'');
 $('#podium').innerHTML=res&&ready?'<div class="podium">'+rows.filter(x=>x.ready).slice(0,3).map((x,i)=>'<div class="p'+(i+1)+'">'+av(x.nick,x.id)+'<b>'+esc(x.nick)+'</b><span class="blk">'+x.pts+'</span></div>').join('')+'</div>':'';
 if(isSel(ev))$('#res').innerHTML=res?'<b>Le vrai podium</b> <span class="mute">· '+r.qual.length+'/'+ev.n+' '+esc(ev.qual)+' annoncés</span><ol>'+ev.slots.map((sl,i)=>'<li>'+esc(sl)+' : '+(r.rank[i]?'<b>'+esc(label(r.rank[i]))+'</b>':'<span class="mute">suspense…</span>')+'</li>').join('')+'</ol>':'<b>Pas encore de résultats</b><div class="mute">Les points tombent pendant le direct, au fil des annonces.</div>';
 else $('#res').innerHTML=res?'<b>Les résultats</b><ol>'+ev.qs.map(q=>{const o=q.o.find(x=>x[0]===r.ans[q.id]);return '<li>'+esc(q.t)+' : '+(o?'<b>'+esc(o[1])+'</b>':'<span class="mute">suspense…</span>')+'</li>';}).join('')+'</ol>':'<b>Pas encore de résultats</b><div class="mute">Les points tombent au fil des annonces.</div>';
 $('#lb').classList.toggle('nores',!res);
 $('#lb').innerHTML=rows.map(x=>{
  let sub,det='';
  if(!x.ready)sub='⏳ Pas encore de prono';
  else if(res)sub=x.parts.filter((y,j)=>j===0||y[1]).map(y=>esc(y[0])+' '+y[1]+' pts').join(' · ')+(x.perfect?' · PODIUM PARFAIT':'')+(isSel(ev)&&x.miss?' · avait '+esc(ev.win)+' ♛':'');
  else sub='✓ Prono validé'+(locked(ev)?'':' · dévoilé à '+hhmm(ev.lockAt));
  if(x.data&&locked(ev)){
   if(isSel(ev)){
    const pod=ev.pre?(x.data.rank||[]):[];
    const q12=(x.data.qual||[]).filter(Boolean),ann=r.qual;
    det='<details><summary>Voir son prono</summary>'+(q12.length?'<div class="q12"><b>Ses '+q12.length+' :</b> '+q12.map(id=>'<span class="'+(ann.length?(ann.includes(id)?'q12ok':'q12no'):'')+'">'+(ann.length&&ann.includes(id)?'✓ ':'')+esc(nm(id,ev))+'</span>').join(' ')+'</div>':'')+pod.map((id,j)=>'<div>'+(j===0?'♛ ':(j+1)+'. ')+esc(label(id,ev))+'</div>').join('')+((x.data.second||[]).some(Boolean)?'<div style="margin-top:6px"><b>'+(ev.pre?'2e chance':'Finalistes')+' :</b> '+x.data.second.map((id,j)=>(j===0?'♛ ':(j+1)+'. ')+esc(nm(id,ev))).join(' · ')+'</div>':'')+'</details>';
   }else det='<details><summary>Voir son prono</summary>'+ev.qs.map(q=>{const o=q.o.find(z=>z[0]===x.data.ans?.[q.id]);return '<div>'+esc(q.t)+' : '+(o?esc(o[1]):'—')+'</div>';}).join('')+'</details>';
  }
  return '<li class="row"><div class="top"><span class="rk">'+(res&&x.ready?x.rank:'')+'</span>'+av(x.nick,x.id)+'<div><div class="nm">'+esc(x.nick)+(x.id===S.data.me.id?' <span class="mute">(toi)</span>':'')+'</div><div class="sub">'+(t2?(x.sec?'<span class="t5 ok">✅ Top 5 validé</span> ':'<span class="t5 no">⏳ Top 5 pas encore validé</span> '):'')+sub+'</div></div><span class="pts">'+(res&&x.ready?x.pts+'<small>pts</small>':'')+'</span></div>'+det+'</li>';
 }).join('');
}

/* ---------- Règles ---------- */
/** Règle de la ligue pour un événement à barème (Miss France…) : « Règle 2 · Express ». */
/* Les 2 règles proposées (Escalier reste lisible pour d'anciennes ligues, mais n'est plus proposée). */
const RULE_KEYS=['potes'];
const ruleOpts=cur=>Object.keys(BAR).filter(k=>RULE_KEYS.includes(k)||k===cur);
const ruleTag=k=>'Règle '+(Object.keys(BAR).indexOf(k)+1)+' '+BAR[k].name;
const RULEX={
 potes:{icon:'🔴',head:L=>'En live pendant l’émission · 2 tours · clôture du tour 1 vers '+L,max:48,steps:L=>[
  ['Tour 1 · Avant et pendant le direct, jusqu’à '+L+' au plus tard','Choisis tes 12 qualifiées. Tu peux les changer autant de fois que tu veux, même pendant l’émission. L’admin ferme ce tour juste avant l’annonce des 12 (au plus tard à '+L+') : garde un œil sur l’heure ! → 1 pt par qualifiée trouvée.'],
  ['Tour 2 · Dès l’annonce des 12, jusqu’à l’annonce des 5 finalistes','Le tour s’ouvre tout seul dans Mon prono. Classe 5 finalistes dans l’ordre (Miss France, puis 1re à 4e dauphine) parmi les 12 vraies qualifiées. Modifiable jusqu’à la fermeture. → 2 pts par finaliste trouvée si elle était dans tes 12 du tour 1, 1 pt sinon.'],
  ['Résultats · l’admin saisit le classement final','10 pts pour la bonne Miss France, 5 pour la 1re dauphine, 3 pour la 2e, 2 pour la 3e, 1 pour la 4e (place exacte seulement). Bonus fidélité : +1 par finaliste qui était déjà dans tes 12.'],
  ['Exemple','9 bonnes qualifiées (9 pts) + 4 finalistes trouvées dont 3 déjà dans tes 12 (2+2+2+1 = 7 pts) + Miss France et 2e dauphine bien placées (10+3 = 13 pts) + fidélité 3 pts = 32 pts.']]},
 express:{icon:'⚡',head:()=>'Un seul tour, tout avant 22 h, puis clôture totale',max:37,steps:()=>[
  ['Tour unique · Jusqu’à 22 h','Choisis tes 12 qualifiées et ton top 5 dans l’ordre. L’émission commence à 21 h 10 : tu as le temps de regarder le défilé des Miss avant de te décider. Modifiable autant de fois que tu veux jusqu’à 22 h.'],
  ['22 h · Clôture totale','Plus rien ne bouge, pas de 2e tour. Tu regardes l’émission et tu suis les points en direct.'],
  ['Résultats · l’admin saisit le classement final','1 pt par qualifiée trouvée, 3 pts par finaliste présente dans ton top 5 (peu importe la place), 10 pts si ta n° 1 est la bonne Miss France.'],
  ['Exemple','8 bonnes qualifiées (8 pts) + 3 finalistes dans ton top 5 (9 pts) + la bonne Miss France (10 pts) = 27 pts.']]},
 escalier:{icon:'🪜',head:()=>'Ancien barème expert',steps:()=>[['Le principe',BAR.escalier?.desc||'']]}};
const lim0=()=>me?.public?.lockAt?hhmm(me.public.lockAt):'22 h 15';
/** Tableau clair des points (Règle 1). */
function ptsTable(){
 const RP=[0,1,2,3,4].map(rp),tot=12+5*2+RP.reduce((a,b)=>a+b,0)+5,tr=(a,b,c='')=>'<tr'+(c?' class="'+c+'"':'')+'><td>'+a+'</td><td class="pv">'+b+'</td></tr>';
 return '<div class="ptab"><h4>🧮 Le comptage des points</h4>'
  +'<table><tbody>'
  +'<tr class="ph"><th colspan="2">① Tes 12 Miss <small>(avant la clôture)</small></th></tr>'
  +tr('Chaque Miss de tes 12 qui est dans les 12 annoncées','+1 pt')
  +tr('<i>L’ordre de tes 12 ne compte pas</i>','—','mt')
  +'<tr class="ph"><th colspan="2">② Ton top 5 <small>(30 min après l’annonce des 12)</small></th></tr>'
  +tr('Finaliste trouvée, <b>déjà dans tes 12</b>','+2 pts')
  +tr('Finaliste trouvée, pas dans tes 12','+1 pt')
  +tr('<i>Bonne place = même place que le vrai classement, <b>qu’elle soit dans tes 12 ou pas</b></i>','—','mt')
  +tr('Bonne place : 1re (Miss France)','+'+RP[0]+' pts','gd')
  +tr('Bonne place : 2e','+'+RP[1]+' pts','gd')
  +tr('Bonne place : 3e','+'+RP[2]+' pts','gd')
  +tr('Bonne place : 4e','+'+RP[3]+' pts','gd')
  +tr('Bonne place : 5e','+'+RP[4]+' pt','gd')
  +'<tr class="ph"><th colspan="2">③ Bonus fidélité <small>(automatique)</small></th></tr>'
  +tr('Chaque finaliste officielle qui était dans tes 12','+1 pt')
  +'<tr class="tot"><td>Maximum</td><td class="pv">'+tot+' pts</td></tr>'
  +'</tbody></table>'
  +'<div class="pex"><b>Exemples</b>'
  +'<p>✅ Miss Provence est dans tes 12, tu la mets <b>1re</b> de ton top 5, elle est élue Miss France :<br>1 (tes 12) + 2 (finaliste) + '+RP[0]+' (bonne place) + 1 (bonus) = <b>'+(1+2+RP[0]+1)+' pts</b></p>'
  +'<p>🟡 Même Miss, mais tu la mets <b>2e</b> et elle gagne :<br>1 + 2 + 0 (mauvaise place) + 1 = <b>4 pts</b></p>'
  +'<p>⚪ Miss pas dans tes 12, tu la mets 3e et elle finit 3e :<br>0 + 1 + '+RP[2]+' + 0 = <b>'+(1+RP[2])+' pts</b></p></div></div>';
}
function ruleX(k,o={}){const r=RULEX[k],b=BAR[k];if(!r||!b)return '';const num=Object.keys(BAR).indexOf(k)+1;
 return '<details class="rulex r-'+k+(o.mini?' mini':'')+'"'+(o.open?' open':'')+'><summary><span class="rxh"><b>'+r.icon+' Règle '+num+' · '+esc(b.name)+'</b><small>'+esc(r.head(o.lim||lim0()))+'</small></span><span class="rxm"></span></summary><ol>'+r.steps(o.lim||lim0()).map(x=>'<li><b>'+esc(x[0])+'</b><span>'+esc(x[1])+'</span></li>').join('')+'</ol>'+(k==='potes'?ptsTable():'')+(r.max?'<p class="rxmax">🏆 '+r.max+' points à prendre</p>':'')+(o.link?'<a href="#regles" class="rxl">Toutes les règles en détail →</a>':'')+'</details>';}
function ruleOf(ev){if(!ev||!isSel(ev))return null;const keys=Object.keys(BAR),i=keys.indexOf(ev.bareme);return i<0?null:{num:i+1,...BAR[ev.bareme]};}
function renderRules(){
 const ev=E();const r=ruleOf(ev);
 $('#rules-dyn').dataset.rule=r?'1':'';
 if(!ev){$('#rules-dyn').innerHTML='<p>Les règles s’affichent dès qu’un événement est ajouté à la ligue.</p>';return;}
 const card=(v,t)=>'<div class="rule"><b>'+v+'</b>'+t+'</div>',W=esc(ev.qual||''),when=esc(fmtDate(ev.lockAt));let h='';
 const banner=r?'<div class="lrule"><small>'+(S.data.league.public?'La règle de la compétition publique':'La règle de ta ligue « '+esc(S.data.league.name)+' »')+' pour '+esc(ev.name)+'</small><b>📜 Règle '+r.num+' · '+esc(r.name)+'</b><span>'+esc(r.tag)+'. '+esc(r.desc)+'</span>'+(isAdmin()&&!S.data.league.public?'<em>Tu organises la ligue : tu peux changer la règle dans la Réglages jusqu’au début du direct.</em>':'')+'</div>':'';
 const lim=esc(hhmm(ev.lockAt));
 if(isSel(ev)&&ev.bareme==='potes'){const RP=Array.from({length:ev.k},(_,i)=>rp(i)),sum=RP.reduce((a,b)=>a+b,0);
  h='<h3>Le déroulé de la soirée</h3><ol class="tl flow">'+
   '<li><b>① Avant et pendant le direct, jusqu’à '+lim+' au plus tard : tes '+ev.n+'</b><span>Choisis les '+ev.n+' '+W+' que tu vois passer. Tu peux changer d’avis pendant l’émission : un chrono s’affiche dans Mon prono. Clôture prévue à '+lim+' au plus tard ; l’organisateur peut fermer un peu avant l’annonce des '+ev.n+'.</span></li>'+
   '<li class="hot"><b>② Dès l’annonce des '+ev.n+' : tes '+ev.k+' finalistes, dans l’ordre</b><span>L’étape 2 s’ouvre toute seule dans Mon prono. Classe '+ev.k+' noms parmi les vrais '+W+', du 1er au '+ev.k+'e. Ça ferme dès que l’organisateur commence à saisir les finalistes.</span></li>'+
   '<li><b>③ Les résultats tombent : le classement</b><span>L’organisateur saisit les finalistes puis le classement de 1 à '+ev.k+'. Les points se calculent en direct dans Classement.</span></li></ol>'+
   '<p>L’objectif : trouver les bons noms, puis prédire le classement final.</p>'+ptsTable()+
  '<h3>1. Les '+ev.n+' '+W+' · jusqu’au '+when+'</h3><div class="rules">'+card('+1','par nom retrouvé parmi les '+ev.n+' officiels')+card(ev.n,'points maximum')+'</div>'+
  '<h3>2. Les '+ev.k+' finalistes · après l’annonce des '+ev.n+'</h3><p style="margin:0">Tu choisis tes '+ev.k+' finalistes parmi les vrais '+W+', directement dans l’ordre : cette liste sert aussi pour l’étape 3. Ça ferme à l’annonce des finalistes.</p><div class="rules">'+card('+2','par finaliste trouvé qui était déjà dans ta liste de départ')+card('+1','par finaliste trouvé qui n’y était pas')+card(2*ev.k,'points maximum')+'</div>'+
  '<h3>3. Le classement final</h3><p style="margin:0">Points uniquement si le nom est exactement à la bonne place. Une erreur de position, c’est 0 point de classement.</p><div class="rules">'+ev.slots.map((sl,i)=>card('+'+RP[i],esc(sl))).join('')+'</div>'+
  '<h3>Bonus fidélité</h3><div class="rules">'+card('+1','par finaliste officiel qui était dans ta liste de départ, même mal placé')+card(ev.k,'points maximum')+'</div>'+
  '<h3>Récapitulatif</h3><div class="rules">'+card(ev.n,'étape 1')+card(2*ev.k,'étape 2')+card(sum,'classement')+card(ev.k,'fidélité')+card(maxPts(ev),'points à prendre')+'</div>'+
  '<p class="mute">En cas d’égalité, celui qui avait '+esc(ev.win)+' à la bonne place passe devant, puis celui qui a trouvé le plus de '+W+'. S’il reste une égalité, les joueurs sont ex æquo.</p>';
 }else if(isSel(ev)&&ev.bareme==='express'){
  h='<h3>Le déroulé</h3><ol class="tl flow"><li><b>① Jusqu’à '+lim+'</b><span>Tes '+ev.n+' '+W+' et ton podium de '+ev.k+'. Modifiable pendant le direct jusqu’au chrono.</span></li><li class="hot"><b>② Pendant le direct</b><span>Tu suis les points en direct dans Classement.</span></li></ol><p>Tout se joue avant le '+when+' : tes '+ev.n+' '+W+' et ton podium de '+ev.k+'. Pendant le direct, tu n’as plus qu’à suivre les points.</p><div class="rules">'+card('+1','par nom trouvé parmi les '+ev.n)+card('+3','par nom de ton podium qui finit dans le vrai top '+ev.k)+card('+10','si tu as '+esc(ev.win))+card(maxPts(ev),'points à prendre')+'</div><p class="mute">En cas d’égalité, celui qui avait '+esc(ev.win)+' passe devant, puis le plus de '+W+'.</p>';
 }else if(isSel(ev)){
  h='<h3>Le déroulé</h3><ol class="tl flow"><li><b>① Jusqu’à '+lim+'</b><span>Tes '+ev.n+' '+W+' et ton podium de '+ev.k+'.</span></li>'+(ev.second?'<li class="hot"><b>② Dès l’annonce des '+ev.n+'</b><span>La 2e chance : refais ton podium avec les vrais '+W+'.</span></li>':'')+'<li><b>'+(ev.second?'③':'②')+' Les résultats</b><span>Les points se calculent en direct.</span></li></ol>';
  const g=[];for(let i=1;i<=ev.n;i++){const v=stairV(i,ev.n),l=g[g.length-1];if(l&&l.v===v&&i!==ev.n)l.b=i;else g.push({v,a:i,b:i});}
  h+='<p>Tu choisis tes '+ev.n+' '+W+', puis ton podium de '+ev.k+'. Les pronos ferment le '+when+' et restent secrets jusque-là.</p>'+
   '<h3>1. Les '+ev.n+' '+W+', en escalier</h3><p style="margin:0">Plus tu en trouves, plus chacun rapporte.</p><div class="rules">'+g.map(x=>card('+'+x.v,x.a===ev.n?'si tu les as tous ('+stair(ev.n,ev.n)+' pts au total)':x.a===x.b?'pour le '+x.a+'e trouvé':'chacun, du '+x.a+'e au '+x.b+'e trouvé')).join('')+'</div>'+
   '<h3>2. Ton podium d’avant-soirée</h3><div class="rules">'+card('+'+V1.in,'par nom de ton podium dans le vrai top '+ev.k)+card('+'+V1.exact,'en plus s’il est à la bonne place')+card('+'+V1.miss,'en plus si tu as '+esc(ev.win))+(ev.k>=3?card('+'+V1.perfect,'podium parfait : les '+ev.k+' dans l’ordre'):'')+'</div>'+
   (ev.second?'<h3>3. La 2e chance</h3><p style="margin:0">Une fois les '+ev.n+' annoncés, tu peux refaire ton podium avec les vrais '+W+', jusqu’à l’annonce des finalistes. Elle rapporte à peu près moitié moins (+'+V2.in+', +'+V2.exact+', +'+V2.miss+', +'+V2.perfect+'), et on garde ton meilleur score entre les deux podiums.</p>':'')+
   (ev.bonus.length?'<h3>Les paris bonus</h3><div class="rules">'+ev.bonus.map(b=>card('+'+b[2],esc(b[1].toLowerCase()))).join('')+'</div>':'')+
   '<p class="mute">'+maxPts(ev)+' points max. En cas d’égalité, celui qui avait '+esc(ev.win)+' dans son prono d’avant passe devant, puis celui qui a le plus de '+W+'.</p>';
 }else h='<p>Une réponse par question avant le '+when+'. Chaque bonne réponse rapporte les points indiqués. Les pronos restent secrets jusqu’à la clôture.</p><div class="rules">'+ev.qs.map(q=>card('+'+q.pts,esc(q.t))).join('')+'</div><p class="mute">'+maxPts(ev)+' points max. En cas d’égalité, le plus de bonnes réponses passe devant.</p>';
 if(isSel(ev))h+='<h3 style="margin-top:26px">La règle du jeu</h3><div class="evl">'+Object.entries(BAR).filter(([k])=>RULE_KEYS.includes(k)||k===ev.bareme).map(([k,b])=>'<div class="evi'+(k===ev.bareme?' cur':'')+'"><div><b>'+esc(b.name)+(k===ev.bareme?' · celui de cet événement':'')+'</b><span class="mute">'+esc(b.tag)+' · '+maxPts(resolve({id:ev.id,ref:ev.ref,def:ev.ref?null:ev,bareme:k,lockAt:ev.lockAt}))+' pts</span><p style="margin:4px 0 0;font-size:15px">'+esc(b.desc)+'</p></div></div>').join('')+'</div>';
 if(ev.votes)h+='<p>Pendant l’émission, vote aussi dans l’onglet Soirée pour la plus belle tenue de chaque tableau et le plus beau costume régional. Pas de points, mais la gloire.</p>';
 $('#rules-dyn').innerHTML=banner+h;
}

/* ---------- Salon ---------- */
const seenKey=()=>'couronnes.seen.'+S.lid;
const dayOf=ms=>{const d=new Date(ms),t=new Date(now());const k=x=>x.toDateString();if(k(d)===k(t))return 'Aujourd’hui';t.setDate(t.getDate()-1);if(k(d)===k(t))return 'Hier';return d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});};
const hm=ms=>new Date(ms).toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
/** Pastille du nombre de messages non lus, sur l'onglet Chat. */
function renderUnread(){
 const posts=S.data?.posts||[],b=$('#unread');
 if(S.cur==='salon'&&!document.hidden&&!forumMode()){const last=posts[posts.length-1];if(last)store.set(seenKey(),String(last.created));b.hidden=$('#unread2').hidden=true;return;}
 const seen=+(store.get(seenKey())||0),n=posts.filter(p=>p.member!==S.data.me.id&&p.created>seen).length;
 b.hidden=!n;b.textContent=n>9?'9+':String(n);const o=(me?.leagues||[]).filter(l=>l.id!==S.lid&&lgUnread(l)).length,b2=$('#unread2');b2.hidden=!n&&!o;b2.textContent=n+o>9?'9+':String(n+o);
}
/** Forum affiché : celui de la ligue, ou le forum général de l'appli. */
/** Forum affiché : un onglet par ligue du joueur + le forum général. Hors de la ligue ouverte, les messages viennent de S.forum. */
const chatTarget=()=>{if(S.demo||!me?.public)return S.lid;const ok=id=>id===me.public.id||id===S.lid||me.leagues.some(l=>l.id===id);
 if(S.chatLid&&ok(S.chatLid))return S.chatLid;return S.data.league?.public?me.public.id:S.lid;};
const forumMode=()=>chatTarget()!==S.lid;
/** Une de mes ligues a-t-elle un message pas encore lu ? (dernier message d'un autre, plus récent que ma dernière visite) */
const lgUnread=l=>!!l.last&&!l.last.mine&&l.last.at>+(store.get('couronnes.seen.'+l.id)||0);
function renderChat(){
 const tg=chatTarget(),fm=tg!==S.lid,fd=fm&&S.forum?.lid===tg?S.forum:null,posts=(fm?fd?.posts:S.data.posts)||[],meId=fm?fd?.me:S.data.me.id,box=$('#posts');
 const tabs=S.demo||!me?.public?[]:[{id:me.public.id,t:'🌍 Général'},...me.leagues.map(l=>({id:l.id,t:'🏆 '+l.name,u:l.id!==tg&&lgUnread(l)}))];
 $('#chsw').hidden=tabs.length<2;
 if(tabs.length>1)$('#chsw').innerHTML=tabs.map(x=>'<button type="button" role="tab" data-chat="'+esc(x.id)+'" aria-selected="'+(x.id===tg)+'">'+esc(x.t)+(x.u?'<em class="tdot">Nouveau</em>':'')+'</button>').join('');
 const atEnd=box.scrollHeight-box.scrollTop-box.clientHeight<80,lastId=box.dataset.last||'',newLast=posts[posts.length-1]?.id||'';
 const pub=me?.public&&tg===me.public.id||(!fm&&!!S.data.league?.public),ol=fm&&me.leagues.find(l=>l.id===tg);
 $('#chat-title').textContent=pub?'Le forum général de Qui l’emporte ?':'Le forum de « '+(ol?ol.name:S.data.league.name)+' »';
 $('#chat-sub').textContent=pub?'Ouvert à tous les joueurs de l’appli':ol?'Visible seulement par cette ligue':S.data.players+' membre'+(S.data.players>1?'s':'')+' · visible seulement par la ligue';
 let html='',prevDay='',prev=null;
 for(const p of posts){
  const day=dayOf(p.created);if(day!==prevDay){html+='<div class="day"><span>'+esc(day)+'</span></div>';prevDay=day;prev=null;}
  const me=p.member===meId,can=me||(fm?isOwner():isAdmin()),grouped=prev&&prev.member===p.member&&p.created-prev.created<5*60e3;
  const ask=S.delAsk==='post:'+p.id;
  html+='<div class="msg'+(me?' me':'')+(grouped?' grp':'')+'">'+(me?'':grouped?'<span class="av-sp"></span>':av(p.nick,p.member))+
   '<div class="bub2">'+(me||grouped?'':'<b style="color:'+hue(p.member)+'">'+esc(p.nick)+'</b>')+'<p>'+esc(p.body)+'</p><time>'+hm(p.created)+'</time>'+
   (can?'<button type="button" class="del" data-rmpost="'+esc(p.id)+'"'+(ask?'':' aria-label="Retirer ce message"')+'>'+(ask?'Retirer ? Touche encore':'×')+'</button>':'')+'</div></div>';
  prev=p;
 }
 box.innerHTML=html||'<p class="empty">Aucun message pour le moment. Lance la discussion !</p>';
 box.dataset.last=newLast;
 const mineNew=posts[posts.length-1]?.member===meId;
 if(atEnd||!lastId||mineNew)box.scrollTop=box.scrollHeight;else if(newLast!==lastId)$('#chat-new').hidden=false;
 if(!fm)renderUnread();
}
/** Récupère seulement les messages : toutes les 3 s sur l'onglet Chat, sinon toutes les 20 s. */
async function pollChat(){
 if(!S.data||document.hidden||S.busy)return;
 if(forumMode()){try{const tg=chatTarget(),d=await call('GET','chat',{league:tg});if(tg!==chatTarget())return;const a=S.forum?.lid===tg?S.forum.posts:[];S.forum={...d,lid:tg};if(S.cur==='salon'&&d.posts.length)store.set('couronnes.seen.'+tg,String(d.posts[d.posts.length-1].created));if(S.cur==='salon'&&(a.length!==d.posts.length||a[a.length-1]?.id!==d.posts[d.posts.length-1]?.id))renderChat();}catch{}}
 try{const d=await call('GET','chat',{league:S.lid});const a=S.data.posts||[];
  if(a.length!==d.posts.length||a[a.length-1]?.id!==d.posts[d.posts.length-1]?.id||a[0]?.id!==d.posts[0]?.id){S.data.posts=d.posts;if(S.cur==='salon'&&!forumMode())renderChat();else renderUnread();}}
 catch{}
}
const DEMO_REPLIES=['Haha, on verra samedi 😏','Moi je mise tout sur la Normandie 👑','Pas d’accord du tout !','Trop hâte du direct 🔥','Ton podium est osé…','Je change mes 12 ce soir je crois 😂'];
/* ---------- Soirée (votes) ---------- */
function renderVotes(){
 const ev=E();if(!ev?.votes)return;
 const open=locked()||isAdmin(),mv=S.data.votes.mine[ev.id]||{},tally=S.data.votes.tally[ev.id]||{},list=[...ev.cands].sort((a,b)=>a[1].localeCompare(b[1],'fr'));
 $('#vote-sub').textContent=open?'Pas de points ici : juste la gloire, et le plaisir de débattre. Touche ta préférée.':'Les votes ouvrent au début de l’émission.';
 const keep=[...document.querySelectorAll('#votes .strip')].map(x=>x.scrollLeft);
 $('#votes').innerHTML=ev.votes.map(([k,t])=>{
  const top=Object.entries(tally[k]||{}).sort((a,b)=>b[1]-a[1]).slice(0,3),max=top[0]?top[0][1]:1;
  return '<div class="vote"><h4>'+esc(t)+'</h4><div class="mine">'+(ev.by[mv[k]]?'Ton vote : <b>'+esc(ev.by[mv[k]][2])+'</b>':'Tu n’as pas encore voté')+'</div>'+
   '<div class="strip">'+list.map(c=>'<button type="button" data-vote="'+k+'|'+c[0]+'" aria-pressed="'+(mv[k]===c[0])+'"'+(open?'':' disabled')+'>'+av(c[2],c[0])+esc(first(c[0],ev))+'</button>').join('')+'</div>'+
   (top.length?'<div class="bars">'+top.map(([id,n])=>'<div class="bar"><span>'+esc(ev.by[id]?.[2]||'?')+'</span><i style="width:'+Math.round(n/max*100)+'%"></i><span>'+n+'</span></div>').join('')+'</div>':'<div class="mute">Aucun vote pour l’instant.</div>')+'</div>';
 }).join('');
 document.querySelectorAll('#votes .strip').forEach((x,i)=>{if(keep[i])x.scrollLeft=keep[i];});
}

/* ---------- Régie ---------- */
/** Chrono du direct : l'organisateur règle l'heure limite des choix et peut la décaler pendant l'émission. */
function renderChronoAdm(ev){
 const box=$('#chronoadm');if(!ev||ev.phase!=='open'){box.innerHTML=ev&&ev.phase!=='open'?'<div class="cha"><p class="mute">Les choix du tour 1 sont fermés pour '+esc(ev.name)+'. Erreur ? Tu peux les rouvrir à tout moment (les résultats déjà saisis sont gardés).</p><div class="chrow"><button class="btn sm" type="button" data-reopen>↺ Rouvrir le tour 1</button></div></div>':'';return;}
 const d=ev.lockAt-now(),what=isSel(ev)?'des '+ev.n+' '+esc(ev.qual):'des réponses';
 box.innerHTML='<div class="cha"><div><span class="ic" aria-hidden="true">⏱</span><b>Chrono du direct</b><p class="mute">Fin des choix '+what+' : <b>'+esc(fmtDate(ev.lockAt))+'</b>'+(d>0?' · dans '+clock2(d):' · déjà passée')+'. Heure estimée de l’annonce des 12 : ajuste-la ici (−15/−5/+5/+15 min) ; les joueurs voient l’heure à jour et le message rouge « valide 15 min avant ».</p></div>'+
  '<div class="chrow"><input type="datetime-local" id="ch-at" value="'+toLocal(ev.lockAt)+'" aria-label="Heure de fin des choix"><button class="btn sm" type="button" data-chset>Enregistrer</button></div>'+
  '<div class="chrow"><button class="btn ghost sm" type="button" data-chadd="-15">−15 min</button><button class="btn ghost sm" type="button" data-chadd="-5">−5 min</button><button class="btn ghost sm" type="button" data-chadd="5">+5 min</button><button class="btn ghost sm" type="button" data-chadd="15">+15 min</button><button class="btn ghost sm danger" type="button" data-chnow>Fermer maintenant</button></div></div>';
}
function renderEvAdmin(){
 const l=events();
 $('#evl').innerHTML=(l.length?l.map(e=>'<div class="evi'+(e.id===E()?.id?' cur':'')+'"><div><b>'+esc(e.name)+'</b><span class="mute">'+(e.format==='sel'?'Sélection de '+e.n+' puis podium de '+e.k:e.qs.length+' question'+(e.qs.length>1?'s':''))+' · clôture '+esc(fmtDate(e.lockAt))+'</span>'+
  (e.global?'<span class="star">⭐ À la une · '+(isOwner()?'catalogue officiel, toutes les ligues':'événement officiel')+'</span>':'')+
  (e.format==='sel'&&e.global&&isAdmin()&&!S.data.league.public?'<label class="mute" style="display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap">Règle de ta ligue <select data-lrule style="min-height:40px;border:2px solid var(--line);border-radius:10px;background:var(--bg);padding:0 8px">'+ruleOpts(e.bareme).map(k=>'<option value="'+k+'"'+(k===e.bareme?' selected':'')+'>Règle '+(Object.keys(BAR).indexOf(k)+1)+' · '+esc(BAR[k].name)+'</option>').join('')+'</select></label>':'')+
  (e.format==='sel'&&canManage(e)&&!e.global?'<label class="mute" style="display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap">Barème <select data-bar="'+esc(e.id)+'" style="min-height:40px;border:2px solid var(--line);border-radius:10px;background:var(--bg);padding:0 8px">'+ruleOpts(e.bareme).map(k=>'<option value="'+k+'"'+(k===e.bareme?' selected':'')+'>'+esc(BAR[k].name)+'</option>').join('')+'</select></label>':'')+'</div><div class="acts">'+
  (e.id===E()?.id?'':'<button class="btn ghost sm" type="button" data-ev="'+esc(e.id)+'">Afficher</button>')+(canManage(e)?'<button class="btn ghost sm" type="button" data-edit="'+esc(e.id)+'">Modifier</button>'+(e.id==='g-mf2027'?'':'<button class="btn ghost sm" type="button" data-rm="'+esc(e.id)+'">'+(S.delAsk==='ev:'+e.id?'Sûr ? Retouche':'Supprimer')+'</button>'):'')+'</div></div>').join(''):'<p class="mute">Aucun événement pour l’instant.</p>')+
  '';
 $('#tplsbox').hidden=!isOwner()&&!S.demo;$('#soonbox').hidden=isOwner()||!!S.demo;
 $('#tpls').innerHTML=TEMPLATES.map(t=>'<button class="tpl" type="button" data-tpl="'+t.key+'"><b>'+esc(t.label)+'</b><span>'+esc(t.hint)+'</span></button>').join('');
}
function openEd(ev,tpl){
 S.ed=ev?ev.id:null;const f=ev||{format:tpl.format,n:tpl.n||10,k:tpl.k||3,second:true,bareme:'potes',lockAt:now()+7*864e5},cat=!!ev?.ref;
 $('#ed').hidden=false;$('#ed-name').value=ev?.name||'';$('#ed-name').disabled=cat;$('#ed-kick').value=ev?.kick||'';$('#ed-kick').disabled=cat;
 $('#ed-lock').value=toLocal(f.lockAt);$('#ed-format').value=f.format;$('#ed-fbox').hidden=!!ev;
 $('#ed-scopebox').hidden=!!ev||!isOwner();$('#ed-scope').value=isAdmin()?'league':'global';$('#ed-scope').querySelector('[value=league]').disabled=!isAdmin();
 $('#ed-n').value=f.n||10;$('#ed-k').value=f.k||3;$('#ed-second').checked=f.second!==false;$('#ed-bareme').value=f.bareme||'potes';
 $('#ed-cbox').hidden=cat;$('#ed-nk').hidden=false;
 const started=!!ev&&(ev.phase!=='open'||hasRes(ev));$('#ed-n').disabled=$('#ed-k').disabled=started&&cat;
 $('#ed-cands').value=ev&&ev.format==='sel'&&!cat?ev.cands.map(c=>c[2]+(c[1]?' | '+c[1]:'')).join('\n'):'';
 $('#ed-qs').value=ev&&ev.format==='q'?ev.qs.map(q=>q.t+' | '+q.pts+'\n'+q.o.map(o=>'- '+o[1]).join('\n')).join('\n\n'):(tpl?.qs||'');
 $('#ed-msg').textContent=ev&&board(ev).some(x=>x.ready)?'Des pronos existent : changer un nom annule les choix faits sur ce nom.':'';
 edFormat();$(cat?'#ed-lock':'#ed-name').focus();
}
function edFormat(){const q=$('#ed-format').value==='q';$('#ed-q').hidden=!q;$('#ed-sel').hidden=q;$('#ed-secbox').hidden=$('#ed-bareme').value!=='escalier';}
function readEd(){
 const old=S.ed?events().find(e=>e.id===S.ed):null,lockAt=new Date($('#ed-lock').value).getTime();
 if(!Number.isFinite(lockAt))throw 'Choisis la date de clôture.';
 const out={lockAt,...(S.ed?{id:S.ed}:{}),...(!S.ed&&isOwner()&&$('#ed-scope').value==='global'?{scope:'global'}:{})},format=old?old.format:$('#ed-format').value;
 if(format==='sel')out.bareme=$('#ed-bareme').value;
 if(old?.ref){const n=Math.round(+$('#ed-n').value),k=Math.round(+$('#ed-k').value);if(n!==old.n||k!==old.k)out.cfg={n,k};return out;}
 const def={name:$('#ed-name').value.trim(),kick:$('#ed-kick').value.trim(),format};
 if(def.name.length<2)throw 'Donne un nom à l’événement.';
 if(format==='sel'){
  const used=new Set(),seen=new Set();
  def.cands=$('#ed-cands').value.split('\n').map(l=>l.split('|').map(x=>x.trim())).filter(x=>x[0]&&!seen.has(x[0].toLowerCase())&&seen.add(x[0].toLowerCase())).slice(0,60)
   .map(([n,sub])=>{const o=old?.cands?.find(c=>c[2]===n);const id=o&&!used.has(o[0])?(used.add(o[0]),o[0]):slug(n,used);return [id,(sub||'').slice(0,40),n.slice(0,40),''];});
  def.n=Math.round(+$('#ed-n').value);def.k=Math.round(+$('#ed-k').value);def.second=$('#ed-second').checked;
  if(def.cands.length<3)throw 'Ajoute au moins 3 participants.';
 }else{
  const qs=[],used=new Set();let q=null;
  $('#ed-qs').value.split('\n').forEach(l=>{l=l.trim();if(!l)return;
   if(/^[-•*]/.test(l)){const t=l.replace(/^[-•*]\s*/,'').trim().slice(0,50);if(t&&q&&!q.o.some(o=>o[1]===t)){const prev=old?.qs?.find(x=>x.id===q.id)?.o.find(o=>o[1]===t);const id=prev&&!q.used.has(prev[0])?prev[0]:slug(t,q.used);q.used.add(id);q.o.push([id,t]);}}
   else{const m=l.match(/^(.*?)\s*(?:\|\s*(\d+))?\s*$/),t=m[1].slice(0,90),prev=old?.qs?.find(x=>x.t===t);const id=prev&&!used.has(prev.id)?(used.add(prev.id),prev.id):slug(t,used);q={id,t,pts:Math.max(1,Math.min(50,+m[2]||1)),o:[],used:new Set()};qs.push(q);}});
  const missing=qs.filter(x=>x.o.length<2).length;
  if(!qs.length)throw 'Ajoute au moins une question, suivie de lignes « - réponse ».';
  if(missing)throw missing+' question'+(missing>1?'s n’ont':' n’a')+' pas encore deux réponses : complète-les ou supprime-les.';
  def.qs=qs.map(({used,...x})=>x);
 }
 out.def=def;return out;
}
const phaseList=ev=>ev.format==='q'?[['open','Pronos ouverts'],['show','Pronos fermés'],['done','Terminé']]:[['open','Pronos ouverts'],['show','Émission en cours'],...(ev.second?[['second',ev.bareme==='potes'?'Ouvrir l’étape 2':'Ouvrir la 2e chance'],['show2',ev.bareme==='potes'?'Fermer l’étape 2':'Fermer la 2e chance']]:[]),['done','Soirée terminée']];
/** Réglages d'une ligue : sa règle, son code d'invitation. Pas de liste d'événements. */
function renderRuleBox(){
 const ev=E(),pub=!!S.data.league.public,box=$('#rulebox'),x=invite(),parts=[];
 if(!pub&&isAdmin()&&S.data.roster){const R=S.data.roster;parts.push('<h3 class="dh">👥 Les membres ('+R.length+')</h3><ul class="oul mem">'+R.map(p=>'<li><div class="olg"><b>'+esc(p.nick)+(p.id===S.data.me.id?' (toi)':'')+'</b>'+(p.role==='admin'?'<span>👑 organise</span>':S.kickAsk===p.id?'<span><button class="btn sm danger" type="button" data-kick="'+esc(p.id)+'">Confirmer</button> <button class="btn ghost sm" type="button" data-kickno>Annuler</button></span>':'<button class="btn ghost sm" type="button" data-kickask="'+esc(p.id)+'">Retirer</button>')+'</div></li>').join('')+'</ul><p class="mute" style="font-size:13px">Retirer un membre supprime aussi ses pronos et ses messages dans la ligue.</p>');}
 if(!pub&&isAdmin()&&ev&&isSel(ev)&&ev.global){
  const until=ev.ref===MF.id?Math.min(ev.lockAt,MF.startAt):ev.lockAt,open=(now()<until&&ev.phase==='open')||isOwner();
  parts.push('<h3 class="dh">📜 Règle de ta ligue</h3><p class="mute">'+(open?'Tu peux la changer jusqu’à '+hhmm(until)+'. Tous les membres la voient dans l’onglet Règles.':'Miss France a commencé : la règle ne change plus.')+'</p><select data-lrule'+(open?'':' disabled')+'>'+ruleOpts(ev.bareme).map(k=>'<option value="'+k+'"'+(k===ev.bareme?' selected':'')+'>Règle '+(Object.keys(BAR).indexOf(k)+1)+' · '+esc(BAR[k].name)+'</option>').join('')+'</select>');
 }
 if(!pub&&x)parts.push('<h3 class="dh">📨 Inviter dans la ligue</h3><p>Code : <b class="code">'+esc(x.code)+'</b></p><div class="acts"><button class="btn sm" type="button" data-inv="wa">Inviter sur WhatsApp</button><button class="btn ghost sm" type="button" data-inv="copy">Copier le lien</button></div>');
 if(ev&&!canManage(ev))parts.push('<p class="mute">⭐ Les résultats de '+esc(ev.name)+' sont saisis par l’équipe de Qui l’emporte ? pour toutes les ligues : tu n’as rien à faire, profite de la soirée !</p>');
 box.hidden=!parts.length;box.innerHTML=parts.join('');
}
/* Admin de l'appli : 2 écrans séparés, Règle 1 (tours en live) et Règle 2 (Express). Une seule saisie officielle pour les deux. */
function renderPath(ev){
 const box=$('#rulepath');if(!box)return;if(!ev||!isSel(ev)){box.innerHTML='';box.hidden=true;return;}box.hidden=false;
 const k=S.rp||'potes',r=ev.results,q=r.qual.length,f=r.fin.length,rk=r.rank.filter(Boolean).length,t=now(),ph=ev.phase;
 const t1=ph==='open'&&t<ev.lockAt,t2=secOpen(ev,t),exOpen=t<Math.min(ev.lockAt,MF.expressAt||MF.startAt)&&ph==='open';
 const st=(ok,txt,cls)=>'<span class="rps '+(cls||(ok?'ok':'wait'))+'">'+txt+'</span>';
 const go=(lbl)=>'<button class="btn ghost sm" type="button" data-rpgo>'+lbl+'</button>';
 const step=(n,title,status,body,acts)=>'<li><div class="rpn">'+n+'</div><div class="rpc"><div class="rpt"><b>'+title+'</b>'+status+'</div>'+(body?'<p>'+body+'</p>':'')+(acts?'<div class="rpa">'+acts+'</div>':'')+'</div></li>';
 const res12=step('📣','Saisir les 12 annoncées',st(q===ev.n,q+'/'+ev.n,q===ev.n?'ok':q?'live':'wait'),'Touche chaque Miss au moment où elle est annoncée.',go('Saisir les 12 →'));
 const res5=step('🎯','Saisir les 5 finalistes',st(f===ev.k,f+'/'+ev.k,f===ev.k?'ok':f?'live':'wait'),'Dès l’annonce des 5 finalistes.',go('Saisir les 5 →'));
 const resR=step('👑','Classement final',st(rk===ev.k,rk+'/'+ev.k,rk===ev.k?'ok':rk?'live':'wait'),'De la 4e dauphine jusqu’à Miss France.',go('Saisir le classement →')+(ph==='done'?'<button class="btn ghost sm" type="button" data-rpph="show2">↺ Rouvrir (corriger)</button>':rk===ev.k?'<button class="btn sm" type="button" data-rpph="done">✓ Terminer la soirée</button>':''));
 let body;
 if(k==='potes')body=step('1','Tour 1 · Les 12 des joueurs',t1?st(1,'Ouvert jusqu’à '+hhmm(ev.lockAt),'live'):st(1,'Fermé','off'),'Les joueurs choisissent et rechangent leurs 12, même pendant le direct. Ferme juste avant l’annonce des 12 (heure modifiable dans le chrono ci-dessous).',t1?'<button class="btn ghost sm danger" type="button" data-chnow>Fermer le tour 1 maintenant</button>':'<button class="btn ghost sm" type="button" data-reopen>↺ Rouvrir le tour 1</button>')
  +res12
  +step('2','Tour 2 · Le top 5 des joueurs',t2?st(1,'Ouvert'+(ev.results.secUntil?' jusqu’à '+hhmm(ev.results.secUntil):''),'live'):q===ev.n?st(1,'Fermé','off'):st(0,'S’ouvre avec les 12'),'S’ouvre tout seul quand les 12 sont saisies, pour '+SEC_MIN+' min. Les joueurs classent 5 Miss parmi les 12 et peuvent rechanger jusqu’à la fermeture (auto, ou ton bouton). « Rouvrir » redonne '+SEC_MIN+' min.',q===ev.n?(t2?'<button class="btn ghost sm danger" type="button" data-rpph="show2" data-sec="1">Fermer le tour 2</button>':'<button class="btn ghost sm" type="button" data-rpph="second" data-sec="0">↺ Rouvrir le tour 2</button>'):'')
  +res5+resR;
 else body=step('1','Pronos Express',exOpen?st(1,'Ouverts jusqu’à 22 h','live'):st(1,'Fermés depuis 22 h','off'),'Les 12 et le top 5 des joueurs, tout avant 22 h. Pas de 2e tour : rien à faire pendant le direct. Les points Express se calculent avec les résultats saisis, même à la fin de l’émission.','')
  +res12+res5+resR;
 box.innerHTML='<div class="rpsw"><button type="button" data-rp="potes" aria-pressed="'+(k==='potes')+'">🔴 Règle 1 · En live</button><button type="button" data-rp="express" aria-pressed="'+(k==='express')+'">⚡ Règle 2 · Express</button></div>'
  +'<p class="mute rpnote">'+(k==='potes'?'Le parcours de la soirée pour les ligues en Règle 1.':'Le parcours de la soirée pour les ligues Express.')+' Les résultats que tu saisis (12, 5, classement) comptent pour les 2 règles en même temps.</p><ol class="rpl">'+body+'</ol>';
}
document.addEventListener('click',async e=>{
 const sw=e.target.closest('[data-rp]');if(sw){S.rp=sw.dataset.rp;renderPath(E());return;}
 if(e.target.closest('[data-rpgo]')){$('#remote')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
 const ph=e.target.closest('[data-rpph]');if(ph){const ev=E();if(!ev)return;const r={...ev.results};if(ph.dataset.sec)r.secDone=ph.dataset.sec==='1';
  await writeResults(ev,r,ph.dataset.rpph,{done:'Soirée terminée : classements définitifs.',show2:ph.dataset.sec?'Tour 2 fermé.':'Rouvert : tu peux corriger.',second:'Tour 2 rouvert : les joueurs peuvent rechanger leur top 5.'}[ph.dataset.rpph]);}
});
function renderAdmin(){
 if(!canAdmin())return;renderEvAdmin();renderRuleBox();
 const ev=E(),mine=canManage(ev);
 // Admin de l'appli sur un événement officiel : les résultats et le chrono passent en tête, valables pour toutes les ligues.
 // La saisie officielle (chrono, tours, résultats) n'existe que dans 👑 Admin → Ligue générale. Dans une ligue : Réglages = invitation, règle, membres.
 const top=isOwner()&&!!ev?.global&&S.data.league.id===me?.public?.id,pub=!!S.data.league.public;
 $('#adminhead').hidden=!top;
 if(top)$('#adminhead').innerHTML='<small>Administration de Qui l’emporte ?</small><b>👑 Admin · '+esc(ev.name)+'</b><p>Ce que tu saisis ici (heure de clôture, 12 qualifiées, 5 finalistes, classement) s’applique <b>à toutes les ligues de l’appli</b>, quelle que soit leur règle. Tu peux corriger à tout moment, même après la fin : les points sont recalculés partout.</p>';
 (top?$('#ownertop'):$('#leaguepart')).after($('#sharedpart'));
 $('#leaguepart').hidden=true;$('#ownertop').after($('#sharedpart'));
 $('#regie-h').textContent=top?'Réglages de cette ligue':'Réglages';$('#regie-p').textContent=top?'Ses événements et sa règle de jeu. Les résultats officiels se saisissent plus haut.':'Toi seul vois cet onglet. Ce que tu touches ici s\'affiche chez tous les membres de la ligue.';$('#resbox').hidden=!ev||!mine;$('#clubnote').hidden=!ev||mine;
 if(ev&&!mine)$('#clubnote').innerHTML='<b>⭐ '+esc(ev.name)+' est un événement officiel.</b><p class="mute">Il est joué dans toutes les ligues. L’équipe de Qui l’emporte ? règle le chrono et saisit les résultats pour tout le monde : tu n’as rien à faire, profite de la soirée !</p>';
 $('#sharedpart').hidden=!top;$('#clubnote').hidden=true;
 renderChronoAdm(top&&mine?ev:null);renderPath(top&&mine?ev:null);if(!ev||!mine||!top)return;
 $('#adm-ev').textContent=ev.name+(ev.global?' · pour toutes les ligues':'');
 $('#phases').innerHTML=phaseList(ev).map(([k,t])=>'<button class="btn ghost" type="button" data-phase="'+k+'" aria-pressed="'+(ev.phase===k)+'">'+t+'</button>').join('');
 $('#man-sel').hidden=!isSel(ev);renderRemote();renderTours(ev);
 if(!isSel(ev))return;if(!S.adm)loadAdm();
 $('#a12h').textContent='Les '+ev.n+' '+ev.qual;$('#a12').textContent=S.adm.qual.length+' / '+ev.n;
 $('#g-adm').innerHTML=ev.cands.map(([id,reg,name])=>'<button class="card" type="button" data-adm="'+esc(id)+'" aria-pressed="'+S.adm.qual.includes(id)+'">'+av(name,id)+'<span><b>'+esc(name)+'</b><small>'+esc(reg||'')+'</small></span><span class="ck">'+(S.adm.qual.includes(id)?'✓':'')+'</span></button>').join('');
 $('#b-admbox').hidden=!ev.bonus.length;
 $('#b-adm').innerHTML=ev.bonus.map(([k,t])=>'<div class="aslot"><label><b>'+esc(t)+'</b></label><select data-abonus="'+k+'">'+opts(S.adm.bonus[k],ev)+'</select></div>').join('');
 $('#s-adm').innerHTML=ev.slots.map((sl,i)=>'<div class="aslot"><label for="a'+i+'"><b>'+esc(sl)+'</b></label><select id="a'+i+'" data-aslot="'+i+'"><option value="">—</option>'+S.adm.qual.map(id=>'<option value="'+esc(id)+'"'+(S.adm.rank[i]===id?' selected':'')+'>'+esc(nm(id,ev))+'</option>').join('')+'</select></div>').join('');
}
/** Récapitulatif clair des tours : qui est gardé au 1er tour (ordre d'annonce), au 2e, puis le classement. */
function renderTours(ev){
 const box=$('#tours');if(!isSel(ev)){box.innerHTML='';return;}
 const r=ev.results,li=(id,tag)=>'<li><span class="tg">'+tag+'</span>'+esc(nm(id,ev))+(ev.by[id]?.[1]?' <small>'+esc(ev.by[id][1])+'</small>':'')+'</li>';
 const col=(title,sub,items,n)=>'<section class="tour"><h4>'+title+'<em>'+sub+'</em></h4>'+(items.length?'<ol>'+items.join('')+'</ol>':'<p class="mute">Rien de saisi pour l’instant.</p>')+(items.length&&items.length<n?'<p class="mute">Encore '+(n-items.length)+' à saisir.</p>':'')+'</section>';
 box.innerHTML='<div class="tours-h"><b>Les tours de la soirée</b><button type="button" class="btn ghost sm" data-edit="'+esc(ev.id)+'">Régler les tours</button></div><div class="tours-g">'+
  col('1er tour',ev.n+' gardé'+(ev.n>1?'s':'')+' · ordre d’annonce',r.qual.map((id,i)=>li(id,i+1)),ev.n)+
  col('2e tour',ev.k+' gardé'+(ev.k>1?'s':''),r.fin.map(id=>li(id,'✓')),ev.k)+
  col('Classement final','de 1 à '+ev.k,r.rank.map((id,i)=>id?li(id,i===0?'♛':i+1):'').filter(Boolean),ev.k)+'</div>';
}
const order=ev=>Array.from({length:ev.k},(_,i)=>ev.k-1-i);
function rStage(ev){const s=ev.results;if(s.qual.length<ev.n)return 1;if(s.fin.length<ev.k)return 2;if(order(ev).some(i=>!s.rank[i]))return 3;return 4;}
function renderRemote(){
 const ev=E(),s=ev.results;
 if(!isSel(ev)){
  const n=ev.qs.filter(q=>s.ans[q.id]).length;
  $('#r-step').textContent=n===ev.qs.length?'C’EST FINI':'EN DIRECT';$('#r-title').textContent='Les bonnes réponses · '+n+'/'+ev.qs.length;
  $('#r-hint').textContent='Touche la bonne réponse dès qu’elle tombe. Retouche pour annuler. Les pronos se ferment à la première réponse.';
  $('#r-grid').innerHTML=ev.qs.map(q=>'<div class="rq"><h4>'+esc(q.t)+'<em>+'+q.pts+'</em></h4><div class="rgrid">'+q.o.map(([oid,t])=>{const on=s.ans[q.id]===oid;return '<button type="button" class="rb'+(on?' done crown':'')+'" data-rqa="'+esc(q.id)+'|'+esc(oid)+'">'+(on?'<i>✓</i>':'')+esc(t)+'</button>';}).join('')+'</div></div>').join('');
  $('#r-undo').hidden=true;return;
 }
 $('#r-undo').hidden=false;
 const stage=rStage(ev),nx=order(ev).find(i=>!s.rank[i]);
 const steps={1:['ÉTAPE 1 SUR 3','Les '+ev.n+' '+ev.qual+' · '+s.qual.length+'/'+ev.n,'Touche chaque nom au moment où il est annoncé.'+(ev.bonus.length?' L’ordre compte pour les paris bonus.':'')],
  2:['ÉTAPE 2 SUR 3','Les '+ev.k+' finalistes · '+s.fin.length+'/'+ev.k,ev.second?'L’étape des joueurs se ferme dès ta première touche ici.':'Touche les finalistes dans n’importe quel ordre.'],
  3:['ÉTAPE 3 SUR 3','Qui est '+(nx!==undefined?ev.slots[nx].toLowerCase():'')+' ?','Les places tombent de la dernière jusqu’à la première.'],
  4:['C’EST FINI',ev.slots[0]+' : '+(s.rank[0]?nm(s.rank[0],ev):''),'Bravo à tous ! Le classement final est en ligne.']};
 const [a,b,c]=steps[stage];$('#r-step').textContent=a;$('#r-title').textContent=b;$('#r-hint').textContent=c;
 const list=stage===1?[...ev.cands].sort((x,y)=>(x[1]||x[2]).localeCompare(y[1]||y[2],'fr')):stage===2?s.qual.map(id=>ev.by[id]):stage===3?s.fin.map(id=>ev.by[id]):s.rank.filter(Boolean).map(id=>ev.by[id]);
 $('#r-grid').innerHTML='<div class="rgrid">'+list.filter(Boolean).map(([id,reg,name])=>{
  let done=false,tag='';
  if(stage===1){const k=s.qual.indexOf(id);done=k>=0;tag=done?String(k+1):'';}
  if(stage===2){done=s.fin.includes(id);tag=done?'✓':'';}
  if(stage>=3){const k=s.rank.indexOf(id);done=k>=0;tag=done?(k===0?'♛':String(k+1)):'';}
  return '<button type="button" class="rb'+(done?' done':'')+(stage===4&&s.rank[0]===id?' crown':'')+'" data-rc="'+esc(id)+'"'+(done||stage===4?' disabled':'')+'>'+(tag?'<i>'+tag+'</i>':'')+esc(name)+'<small>'+esc(reg||'')+'</small></button>';
 }).join('')+'</div>';
 $('#r-undo').disabled=!s.qual.length;
}
async function writeResults(ev,results,phase,msg){
 if(S.busy)return;S.busy++;
 try{await call('POST','results',{league:S.lid,event:ev.id,results,phase,rev:ev.rev,reopen:phase==='second'&&ev.phase==='second'&&!secOpen(ev,now())});$('#r-msg').textContent=msg||'';if(S.demo)await demoBots();await refresh();}
 catch(e){$('#r-msg').textContent=e.message;await refresh().catch(()=>{});}
 finally{S.busy--;}
}
function rTap(id){
 const ev=E(),st=ev.results,qual=[...st.qual],fin=[...st.fin],rank=Array.from({length:ev.k},(_,i)=>st.rank[i]||''),bonus={...st.bonus},stage=rStage(ev);
 let phase=ev.phase==='open'?'show':ev.phase,secDone=st.secDone,msg='';
 if(stage===1){if(qual.includes(id))return;qual.push(id);bonus.first=qual[0];if(qual.length===ev.n){bonus.last=id;if(ev.second&&!secDone){phase='second';msg='Les '+ev.n+' sont là, l’étape suivante est ouverte pour les joueurs !';}else msg='Les '+ev.n+' sont là.';}else msg=nm(id,ev)+' est qualifié·e.';}
 else if(stage===2){if(fin.includes(id))return;fin.push(id);if(!secDone){secDone=true;phase='show2';}msg=fin.length===ev.k?'Les '+ev.k+' finalistes sont là.':nm(id,ev)+' est en finale.';}
 else if(stage===3){const sl=order(ev).find(i=>!rank[i]);if(sl===undefined||rank.includes(id))return;rank[sl]=id;if(sl===1){const last=fin.find(x=>!rank.includes(x));if(last)rank[0]=last;}
  if(rank[0]){phase='done';msg=ev.slots[0]+' : '+nm(rank[0],ev)+' !';confetti();}else msg=nm(id,ev)+' : '+ev.slots[sl].toLowerCase()+'.';}
 writeResults(ev,{qual,fin,rank,bonus,secDone},phase,msg);
}
document.addEventListener('click',e=>{if(e.target.closest('#r-undo'))rUndo();});
function rUndo(){
 const ev=E(),st=ev.results,qual=[...st.qual],fin=[...st.fin],rank=Array.from({length:ev.k},(_,i)=>st.rank[i]||''),bonus={...st.bonus};let phase=ev.phase,secDone=st.secDone;
 const filled=rank.map((x,i)=>x?i:-1).filter(i=>i>=0);
 if(filled.length){if(rank[0]&&rank[1]){rank[0]='';rank[1]='';}else rank[filled[0]]='';if(phase==='done')phase='show2';}
 else if(fin.length){fin.pop();if(!fin.length&&phase==='show2'&&ev.second){secDone=false;phase='second';}}
 else if(qual.length){const was=qual.length;qual.pop();if(was===ev.n){delete bonus.last;if(phase==='second')phase='show';}if(!qual.length)delete bonus.first;else bonus.first=qual[0];}
 else return;
 writeResults(ev,{qual,fin,rank,bonus,secDone},phase,'Annulé.');
}

/* ---------- Rendu et onglets ---------- */
const views=['jouer','soiree','classement','salon','regles','admin'];
function route(){
 let h=location.hash.slice(1);if(!views.includes(h)||(h==='admin'&&!canAdmin())||h==='soiree')h='jouer';
 if(h!=='salon')S.back=h;
 S.cur=h;views.forEach(v=>{$('#v-'+v).hidden=v!==h;document.querySelectorAll('.nav [data-tab="'+v+'"],.ltabs [data-tab="'+v+'"]').forEach(t=>t.setAttribute('aria-current',v===h?'page':'false'));});
}
function render(){
 renderHead();if(!S.data)return;
 renderUnread();
 if(S.cur==='jouer'){renderPlay();renderMini();}else if(S.cur==='soiree')renderVotes();else if(S.cur==='classement')renderBoard();else if(S.cur==='salon')renderChat();else if(S.cur==='regles')renderRules();else if(S.cur==='admin')renderAdmin();
}
function confetti(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const box=document.createElement('div');box.className='confetti';const cols=['#002395','#ffffff','#e1000f','#e0b043'];
 box.innerHTML=Array.from({length:70},(_,i)=>'<i style="left:'+Math.random()*100+'%;background:'+cols[i%4]+';animation-delay:'+(Math.random()*.6)+'s;animation-duration:'+(1.8+Math.random())+'s"></i>').join('');
 document.body.appendChild(box);setTimeout(()=>box.remove(),3200);
}
function goStep(n){S.step=n;renderPlay();window.scrollTo({top:$('#play').getBoundingClientRect().top+scrollY-12,behavior:'smooth'});}

/* ---------- Compte, ligues et essai ---------- */
function authTab(t){for(const k of ['signup','login']){$('#'+k).hidden=k!==t;$('#t-'+k).setAttribute('aria-selected',String(k===t));}$('#forgot').hidden=true;$('#resetpw').hidden=true;$('#auth .tabs').hidden=false;}
function setSession(t){session=t;store.set(KEY,t||null);}
/* Onglet Général de l'accueil : le classement de tous les pseudos, filtré par règle, ou par une de mes ligues. */
function renderGFilt(){
 if(!me)return;const pubs=(me.publics||[]).map(p=>({id:p.id,t:p.bareme==='express'?'⚡ Général · Règle 2':'🔴 Général · Règle 1'}));
 if(!S.gsel||!['*',...pubs.map(p=>p.id),...me.leagues.map(l=>l.id)].includes(S.gsel))S.gsel='*';
 $('#gfilt').innerHTML='<button type="button" role="tab" data-gsel="*" aria-selected="'+(S.gsel==='*')+'">🏅 Tous les paris</button>'+pubs.map(p=>'<button type="button" role="tab" data-gsel="'+esc(p.id)+'" aria-selected="'+(p.id===S.gsel)+'">'+p.t+'</button>').join('')+me.leagues.map(l=>'<button type="button" role="tab" data-gsel="'+esc(l.id)+'" aria-selected="'+(l.id===S.gsel)+'">🏆 '+esc(l.name)+'</button>').join('');
}
/** Classement de tous les paris : meilleur score de chaque joueur sur toutes ses parties, ou cumul. */
async function loadRanking(job){
 const d=await call('GET','ranking');if(job!==S.gjob)return;const sum=S.gmode==='sum',rows=sum?d.sum:d.best,f=sum?'sum':'best';
 const g=$('#grx');g.dataset.k='*';g.innerHTML='<div class="gmode"><button type="button" class="pill" data-gmode="best" aria-pressed="'+!sum+'">🥇 Meilleur score</button><button type="button" class="pill" data-gmode="sum" aria-pressed="'+sum+'">➕ Cumul</button></div><p class="rhelp">'+(sum?'Le total des points de <b>tous tes paris</b> : plus tu joues de parties (ligues, Règle 1 et Règle 2), plus tu cumules.':'Ta <b>meilleure partie</b> compte : si tu fais 48 dans une ligue, c’est 48 qui s’affiche ici.')+'</p>';
 $('#pubplay').hidden=true;
 $('#gsub').textContent=d.players?d.players+' joueur'+(d.players>1?'s':'')+' avec au moins un prono'+(d.res?'':' · les points arrivent avec les premiers résultats'):'Personne n’a encore de prono.';
 const all=rows.some(x=>x.me)||!d.me?rows:[...rows,{...d.me,me:true}];
 $('#gboard').classList.toggle('nores',!d.res);
 $('#gboard').innerHTML=all.map(x=>'<li class="row'+(x.me?' me':'')+'"><div class="top"><span class="rk">'+(sum?x.rs:x.rb)+'</span>'+av(x.nick,x.nick)+'<div><div class="nm">'+esc(x.nick)+(x.me?' <span class="mute">(toi)</span>':'')+'</div><div class="sub">'+x.n+' pari'+(x.n>1?'s':'')+(sum?' · meilleur '+x.best+' pts':' · cumul '+x.sum+' pts')+'</div></div><span class="pts">'+x[f]+'<small>pts</small></span></div></li>').join('');
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-gmode]');if(!b)return;S.gmode=b.dataset.gmode;loadGBoard();});
async function loadGBoard(){
 if(!me||S.htab!=='open')return;renderGFilt();const id=S.gsel;if(!id)return;const job=++S.gjob;
 if(id==='*'){try{await loadRanking(job);}catch(e){if(job===S.gjob)$('#gsub').textContent=e.message;}return;}
 const pub=(me.publics||[]).some(p=>p.id===id);
 {const pp=$('#pubplay');pp.hidden=!pub;pp.dataset.pubid=id;}
 try{const d=await call('GET','state',{league:id});if(job!==S.gjob)return;
  const r=d.events.find(x=>x.global)||d.events[0],rows0=(r&&d.boards[r.id])||[],rows=pub?rows0.filter(x=>x.ready):rows0;S.gsDone=true;
  const res=rows.some(x=>x.pts>0);
  const rl=BAR[d.league?.bareme]?.name;{const g=$('#grx');if(g.dataset.k!==(d.league?.bareme||'')){g.dataset.k=d.league?.bareme||'';g.innerHTML=ruleX(d.league?.bareme,{mini:true});}}$('#gsub').textContent=pub?(rows.length>=100?'Les 100 premiers sur '+d.players+' joueurs de la ligue générale'+(rl?' · règle '+rl:''):rows.length?rows.length+' joueur'+(rows.length>1?'s':'')+' avec un prono dans la ligue générale'+(rl?' · règle '+rl:''):'Personne n’a encore de prono dans la ligue générale.'):rows.length+' joueur'+(rows.length>1?'s':'')+' dans ta ligue'+(rl?' · règle '+rl:'');
  $('#gboard').classList.toggle('nores',!res);
  $('#gboard').innerHTML=rows.map((x,i)=>'<li class="row'+(x.id===d.me?.id?' me':'')+'"><div class="top"><span class="rk">'+(res?x.rank:i+1)+'</span>'+av(x.nick,x.id)+'<div><div class="nm">'+esc(x.nick)+(x.id===d.me?.id?' <span class="mute">(toi)</span>':'')+'</div><div class="sub">'+((r?.results?.qual||[]).length>=12?(x.sec?'<span class="t5 ok">✅ Top 5 validé</span>':'<span class="t5 no">⏳ Top 5 pas encore validé</span>'):(x.ready?'✓ Prono validé':'⏳ Pas encore de prono'))+'</div></div><span class="pts">'+(x.pts||0)+'<small>pts</small></span></div></li>').join('');
 }catch(e){if(job===S.gjob)$('#gsub').textContent=e.message;}
}
document.addEventListener('click',e=>{const g=e.target.closest('[data-gsel]');if(!g)return;S.gsel=g.dataset.gsel;renderGFilt();loadGBoard();});
/* Onglet Rejoindre : l'annuaire des ligues (générale, ouvertes, privées). */
async function loadDir(){
 if(!me)return;try{const d=await call('GET','leagues');const R=k=>{const i=Object.keys(BAR).indexOf(k);return i<0?'':'Règle '+(i+1)+' · '+BAR[k].name;};
  const go=l=>'<button type="button" class="btn ghost sm" data-league="'+esc(l.id)+'">Entrer ›</button>';
  const row=(l,ic,tag,btn)=>'<li class="row'+(l.mine?' lmine':'')+'"><div class="top"><span class="rk">'+ic+'</span><div><div class="nm">'+esc(l.name)+'</div><div class="sub">'+tag+' · '+l.players+' joueur'+(l.players>1?'s':'')+(l.mine?' · <b class="lin">✓ tu y es</b>':'')+'</div></div>'+btn+'</div></li>';
  const g=d.general,L=[...d.leagues].sort((a,b)=>(b.mine-a.mine)||(b.players-a.players)||a.name.localeCompare(b.name));
  $('#dir').innerHTML='<ol class="lb gboard ldir">'+row(g,'🌍','Ouverte à tous',g.mine?go(g):'<button type="button" class="btn sm" data-league="'+esc(g.id)+'">Rejoindre</button>')
   +L.map(l=>row(l,l.open?'🔓':'🔒',l.open?'Ouverte':'Privée',l.mine?go(l):l.open?'<button type="button" class="btn sm" data-joincode="'+esc(l.code)+'">Rejoindre</button>':'<span class="mute dlock">Code requis</span>')).join('')+'</ol>';
 }catch(e){$('#dir').innerHTML='<p class="mute">'+esc(e.message)+'</p>';}
}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-joincode]');if(!b)return;b.disabled=true;try{const x=await call('POST','join',{code:b.dataset.joincode});await loadMe();await enter(x.league);}catch(err){say(err.message,true);b.disabled=false;}});
/* Règle de la ligue générale : choisie par l'admin de l'appli, jusqu'au début de Miss France. */
function renderGRule(){
 if(!me?.account.owner||!me.public)return;const cur=me.public.bareme;
 $('#grule').innerHTML='<b>🌍 Règle de la ligue générale</b><select data-grule>'+ruleOpts(S.grule||cur).map(k=>'<option value="'+k+'"'+(k===(S.grule||cur)?' selected':'')+'>Règle '+(Object.keys(BAR).indexOf(k)+1)+' · '+esc(BAR[k].name)+'</option>').join('')+'</select>';
}
document.addEventListener('change',async e=>{const s=e.target.closest('[data-grule]');if(!s)return;try{await call('POST','rules',{league:me.public.id,bareme:s.value});S.grule=s.value;if(me.public)me.public.bareme=s.value;renderLobby();say('Ligue générale : '+BAR[s.value].name+'.');}catch(err){say(err.message,true);}});
function homeMark(t){document.querySelectorAll('#gnav [data-htab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.htab===t)));}
function homeTab(t0){const t=t0==='create'||t0==='join'?'leagues':t0==='miss'?'mine':t0;const was=S.htab;S.htab=t;store.set('couronnes.htab',t);if(t==='leagues')loadDir();if(t==='admin')renderGRule();if(t==='open'&&(was!=='open'||!$('#gboard').innerHTML))loadGBoard();if(t==='mine'&&me){if(was!=='mine')$('#hm-res').innerHTML='';loadHomeMiss();}document.querySelectorAll('.tiles [data-htab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.htab===t)));document.querySelectorAll('.hpane').forEach(p=>p.hidden=!(p.dataset.pane===t||(t==='leagues'&&(p.dataset.pane==='create'||p.dataset.pane==='join'))||(t==='mine'&&p.dataset.pane==='miss')));}
document.addEventListener('click',e=>{const b=e.target.closest('[data-htab]');if(!b)return;if(S.data){S.htab=b.dataset.htab;homeMark(S.htab);exit();scrollTo(0,0);return;}homeTab(b.dataset.htab);if(b.closest('.tiles')&&$('#home .evhead'))scrollTo({top:$('#home .evhead').getBoundingClientRect().top+scrollY-70,behavior:'smooth'});if(b.dataset.htab==='create')$('#roomName').focus({preventScroll:true});else if(b.dataset.htab==='join')$('#code').focus({preventScroll:true});});
/* Pseudo proposé à l'inscription : « Prénom N. », ou une variante au dé 🎲. Modifiable librement. */
const NICKS=['👑','la Couronne','Star','Diva','le Pronostiqueur','Fan de Miss','du Jury','Écharpe d’or'];let nickTouched=false,nickN=0;
function autoNick(){if(nickTouched)return;const f=$('#su-first').value.trim(),l=$('#su-last').value.trim();$('#su-nick').value=f?(f+(l?' '+l[0].toLocaleUpperCase('fr')+'.':'')).slice(0,24):'';}
$('#su-first').addEventListener('input',autoNick);$('#su-last').addEventListener('input',autoNick);
$('#su-nick').addEventListener('input',()=>{nickTouched=!!$('#su-nick').value;});
$('#su-dice').addEventListener('click',()=>{const f=$('#su-first').value.trim()||'Joueur';nickTouched=true;$('#su-nick').value=(f+' '+NICKS[nickN++%NICKS.length]).slice(0,24);});
function renderLobby(){
 $('#auth').hidden=!!me;$('#home').hidden=!me;$('#landing').hidden=!!me;$('.intro').hidden=!me;$('#homefab').hidden=!me?.public;$('#gnav').hidden=!me;renderHead();if(!me)return;
 const a=me.account;
 $('#acct-mail').textContent='Connecté avec '+a.email;
 $('#pubr').innerHTML=(me.publics||[]).map(p=>'<button type="button" data-pubid="'+esc(p.id)+'"><b>Règle '+p.rule+'</b><span>'+esc(p.name)+'</span></button>').join('');
 $('#t-admin').hidden=!a.owner;if(!a.owner&&S.htab==='admin')S.htab='';$('#hrules').innerHTML=RULE_KEYS.map(k=>ruleX(k,{open:true})).join('');if(!$('#missl').innerHTML){$('#misslist').querySelector('summary b').textContent='👑 La liste des '+MF.cands.length+' Miss';$('#missl').innerHTML='<ol class="mlist">'+MF.cands.slice().sort((a,b)=>a[1].localeCompare(b[1],'fr')).map(c=>'<li><b>Miss '+esc(c[1])+'</b><span>'+(c[3]?esc(c[3].charAt(0).toUpperCase()+c[3].slice(1)):'')+'</span></li>').join('')+'</ol>';}$('#homefab').hidden=!me.public;if(a.owner&&!S.users){loadUsers();loadTeam();}
 if(!$('#acctf').contains(document.activeElement)){$('#ac-first').value=a.first;$('#ac-last').value=a.last;$('#ac-nick').value=a.nick||'';$('#ac-optin').checked=a.optin;}
 const seen=id=>+(store.get('couronnes.seen.'+id)||0),ago=t=>{const m=Math.round((Date.now()-t)/6e4);return m<1?'à l’instant':m<60?'il y a '+m+' min':m<1440?'il y a '+Math.round(m/60)+' h':dayOf(t);};
 const unread=l=>!!l.last&&!l.last.mine&&l.last.at>seen(l.id);
 {const n=me.leagues.filter(unread).length,t=$('#t-mine');t.hidden=!me.leagues.length;t.textContent=n?n+' nouveau'+(n>1?'x':''):String(me.leagues.length);t.classList.toggle('new',!!n);}
 if(!S.htab)S.htab=store.get('couronnes.htab')||'mine';if(['miss','create','join'].includes(S.htab))S.htab=S.htab==='miss'?'mine':'leagues';if(S.htab==='admin'&&!a.owner)S.htab='mine';homeTab(S.htab);
 $('#myleagues').innerHTML='<h3 class="dh lh">🏆 Mes ligues</h3>'+(me.public?'<ol class="llist"><li><button type="button" class="lrow gen" data-league="'+esc(me.public.id)+'"><span class="av" style="background:#2541d6">🌍</span><span class="lx"><b>Ligue générale</b><small>Tous les joueurs de l’appli</small></span><em class="lgo">›</em></button></li></ol>':'')+(me.leagues.length?'<ol class="llist">'+me.leagues.map(l=>{const u=unread(l);return '<li><button type="button" class="lrow'+(u?' new':'')+'" data-league="'+esc(l.id)+'">'+av(l.name,l.id)+'<span class="lx"><b>'+esc(l.name)+'</b><small>par '+esc(l.author||'?')+(l.role==='admin'?' (toi)':'')+' · '+(l.players||1)+' joueur'+((l.players||1)>1?'s':'')+'</small>'+(l.last?'<small class="lm">💬 '+(l.last.mine?'Toi':esc(l.last.nick))+' : '+esc(l.last.body)+'</small>':'')+'</span>'+(u?'<em class="dot">Nouveau</em>':'<em class="lgo">›</em>')+'</button></li>';}).join('')+'</ol>':'<p class="mute">Tu n’as pas encore de ligue entre amis. Crée la tienne ou rejoins celle d’un ami avec son code.</p><div class="acts"><button class="btn sm" type="button" data-htab="create">➕ Créer une ligue</button><button class="btn ghost sm" type="button" data-htab="join">🔑 Rejoindre</button></div>')+'<button type="button" class="btn ghost hrl" data-htab="rules">📜 Les règles et la liste des 31 Miss</button>';
 $('#rule-x').innerHTML=ruleX($('[name=rule]:checked')?.value||'potes');
}
async function loadMe(){
 S.token=session;S.demo=null;
 try{me=await call('GET','me');}
 catch(e){if(e.status===401){setSession('');me=null;}else say(e.message,true);}
 renderLobby();return me;
}
/** Rattache au compte les ligues jouées avec l'ancienne version, sans compte. */
async function claimOld(){
 let old;try{old=JSON.parse(store.get(OLD)||'[]');}catch{old=[];}
 if(!Array.isArray(old)||!old.length)return;
 for(const x of old)if(/^[0-9a-f]{64}$/.test(x?.token??''))await call('POST','claim',{legacy:x.token}).catch(()=>{});
 store.set(OLD,null);
}
async function signedIn(t,msg){
 setSession(t);S.token=t;await claimOld();await loadMe();say(msg);window.scrollTo(0,0);
 if(S.pendingCode){$('#code').value=S.pendingCode;S.pendingCode='';await joinLeague();}
}
async function enter(id,view){S.chatLid='';S.forum=null;
 const seq=++S.job;S.demo=null;S.token=session;S.lid=id;S.data=null;S.view=null;
 try{await refresh();if(seq!==S.job)return;store.set(LAST,id);if(view&&views.includes(view))history.replaceState(null,'','#'+view);showArena();}
 catch(e){if(seq===S.job){S.lid='';if(e.status===401){setSession('');me=null;renderLobby();}say(e.message,true);}}
}
function showArena(){$('#lobby').hidden=true;$('#arena').hidden=false;if(!views.includes(location.hash.slice(1)))history.replaceState(null,'','#jouer');route();render();say();window.scrollTo(0,0);}
function exit(){S.fromHome=false;$('#v-salon').hidden=true;document.body.classList.remove('forum-open');++S.job;S.token=session;S.demo=null;S.data=null;S.lid='';store.set(LAST,null);$('#arena').hidden=true;$('#lobby').hidden=false;history.replaceState(null,'',location.pathname);say();loadMe();}
async function joinLeague(){
 const code=$('#code').value.trim();if(!code){$('#code').focus();return;}
 try{const x=await call('POST','join',{code});$('#code').value='';await loadMe();await enter(x.league);}catch(e){say(e.message,true);}
}
function download(name,obj){
 const u=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
async function startDemo(){
 ++S.job;const core=createCore(memoryStore(),undefined,{owners:['toi@essai.local']});S.demo=core;S.token='';
 const run=async(m,a,b,t)=>{const r=await core(m,a,b,t);if(r.status>=400)throw Error(r.data.error);return r.data;};
 const acc=(first,last)=>run('POST','signup',{email:first.toLowerCase()+'@essai.local',first,last,password:'essai-'+first+'-local',terms:true});
 const me0=await acc('Toi','Essai');S.token=me0.token;
 const {league}=await run('POST','create',{name:'La ligue d’essai'},me0.token);S.lid=league;
 let st=await run('GET','state',{league},me0.token);
 if(!st.events.some(e=>e.ref===MF.id))await run('POST','event',{league,ref:MF.id},me0.token);
 st=await run('GET','state',{league},me0.token);const mf=st.events.find(e=>e.ref===MF.id);
 await run('POST','event',{league,id:mf.id,lockAt:Date.now()+2*36e5},me0.token);
 const ids=MF.cands.map(c=>c[0]);
 S.bots=[];
 for(const [first,last,from] of [['Camille','Martin',2],['Lou','Bernard',6]]){
  const b=await acc(first,last);await run('POST','join',{code:st.league.invite},b.token);S.bots.push({token:b.token,from});
  await run('POST','pick',{league,event:mf.id,kind:'pre',data:{qual:ids.slice(from,from+12),rank:ids.slice(from,from+5)}},b.token);
 }
 S.data=null;S.view=mf.id;await refresh();showArena();
 say('Essai lancé : choisis tes 12, valide, puis va dans Réglages pour simuler la soirée.',false,true);
}
/** Dans l'essai, les amis fictifs jouent l'étape 2 dès qu'elle s'ouvre. */
async function demoBots(){
 const st=await S.demo('GET','state',{league:S.lid},S.token);
 for(const row of st.data.events){const ev=resolve(row);if(!ev||!secOpen(ev,now()))continue;
  for(const b of S.bots){const q=ev.results.qual,start=b.from%q.length;await S.demo('POST','pick',{league:S.lid,event:ev.id,kind:'second',data:{second:[...q.slice(start),...q.slice(0,start)].slice(0,ev.k)}},b.token);}}
}
function invite(){
 const code=S.data?.league?.invite;if(!code)return null;
 const u=new URL('/',location.origin);u.hash='join='+code;
 const evs=events().filter(e=>e.phase!=='done').map(e=>e.name);
 return {code,url:u.href,msg:'Rejoins ma ligue « '+S.data.league.name+' » sur Qui l’emporte ?'+(evs.length?' pour les pronos '+evs.slice(0,3).join(', '):'')+'. Jeu gratuit, sans mise. Code : '+code+'\n'+u.href};
}

/* ---------- Clics ---------- */
document.addEventListener('click',async e=>{
 const t=e.target,ev=E();
 if(t.closest('[data-chset]')){const v=new Date($('#ch-at').value).getTime();if(Number.isFinite(v))await act('POST','event',{id:ev.id,lockAt:v},'Fin des choix réglée à '+hhmm(v)+'.');return;}
 const ca=t.closest('[data-chadd]');if(ca){const v=Math.max(now()+60e3,ev.lockAt)+(+ca.dataset.chadd)*60e3;const w=+ca.dataset.chadd<0?Math.max(now()+60e3,ev.lockAt+(+ca.dataset.chadd)*60e3):v;await act('POST','event',{id:ev.id,lockAt:w},'Fin des choix : '+hhmm(w)+'.');return;}
 if(t.closest('[data-reopen]')){const to=ev.ref===MF.id&&now()<MF.lockAt-15*60e3?MF.lockAt:Math.max(ev.lockAt,now()+15*60e3);await act('POST','event',{id:ev.id,lockAt:to},'Fin du tour 1 : '+hhmm(to)+'.');const e2=E();await writeResults(e2,e2.results,'open','Tour 1 rouvert : les joueurs peuvent rechanger leurs choix.');return;}
 if(t.closest('[data-chnow]')){await act('POST','event',{id:ev.id,lockAt:now()},'Choix fermés.');return;}
 const em=t.closest('[data-emo]');if(em){const m=$('#message'),i=m.selectionStart??m.value.length;m.value=(m.value.slice(0,i)+em.dataset.emo+m.value.slice(m.selectionEnd??i)).slice(0,400);m.focus();m.selectionStart=m.selectionEnd=i+em.dataset.emo.length;return;}
 const lg=t.closest('[data-league]');if(lg){enter(lg.dataset.league);return;}
 if(t.closest('[data-play]')){const b=$('#playbox');b.hidden=false;b.scrollIntoView({behavior:'smooth',block:'start'});if(!me?.leagues.length)setTimeout(()=>$('#roomName').focus({preventScroll:true}),400);return;}
 const pi=t.closest('[data-pubid]');if(pi&&me){if(pi.dataset.pubid!==S.lid)enter(pi.dataset.pubid,S.data?location.hash.slice(1):'jouer');return;}
 const pb=t.closest('[data-public]');if(pb&&me?.public){enter(me.public.id,pb.dataset.public);return;}
 const au=t.closest('[data-auth]');if(au){authTab(au.dataset.auth);return;}
 const evb=t.closest('[data-ev]');if(evb){setView(evb.dataset.ev);return;}
 const sz=t.closest('[data-season]');if(sz){S.season=sz.dataset.season==='1';renderBoard();return;}
 const st=t.closest('[data-step]');if(st){goStep(+st.dataset.step);return;}
 const p=t.closest('[data-pick]');
 if(p&&!p.disabled){
  const id=p.dataset.pick,l=S.draft.qual,i=l.indexOf(id);
  if(i>=0)l.splice(i,1);else if(l.length<ev.n)l.push(id);else{say('Déjà '+ev.n+' ! Retire un nom avant d’en ajouter un autre.');return;}
  S.draft.rank=S.draft.rank.map(x=>l.includes(x)?x:'');S.dirty=true;S.editing=true;const ci=curIdx();renderPlay();
  if(S.mode!=='grid'&&i<0&&!S.onlyMine)setTimeout(()=>goSlide(ci+1),350);return;
 }
 const an=t.closest('[data-ans]');if(an&&!an.disabled){const [q,o]=an.dataset.ans.split('|');S.draft.ans[q]=S.draft.ans[q]===o?'':o;S.dirty=true;S.editing=true;renderPlay();return;}
 const rc=t.closest('[data-rc]');if(rc&&!rc.disabled){rTap(rc.dataset.rc);return;}
 const rqa=t.closest('[data-rqa]');
 if(rqa){const [q,o]=rqa.dataset.rqa.split('|'),ans={...ev.results.ans};if(ans[q]===o)delete ans[q];else ans[q]=o;const all=ev.qs.every(x=>ans[x.id]);
  if(all&&ans[q])confetti();writeResults(ev,{ans},all?'done':ev.phase==='open'||ev.phase==='done'?'show':ev.phase,ans[q]?'Bonne réponse enregistrée.':'Retirée.');return;}
 const ss=t.closest('[data-sslot]');if(ss&&!ss.disabled){const i=+ss.dataset.sslot;if(i===S.sec.slot&&S.sec.rank[i]){S.sec.rank[i]='';S.sec.dirty=true;}S.sec.slot=i;renderSec();return;}
 const sc=t.closest('[data-schip]');if(sc){const id=sc.dataset.schip,r=S.sec.rank;r.forEach((x,j)=>{if(x===id)r[j]='';});r[S.sec.slot]=id;S.sec.dirty=true;const n=r.findIndex(x=>!x);if(n>=0)S.sec.slot=n;renderSec();return;}
 const vt=t.closest('[data-vote]');if(vt&&!vt.disabled){const [k,id]=vt.dataset.vote.split('|'),cur=S.data.votes.mine[ev.id]?.[k];await act('POST','vote',{event:ev.id,key:k,cand:cur===id?'':id});return;}
 const jp=t.closest('[data-jump]');
 if(jp){if(S.mode==='grid'){S.mode='run';renderGrid();}const k=[...$('#run').querySelectorAll('.sl')].findIndex(x=>x.dataset.slide===jp.dataset.jump);if(k<0){S.q='';$('#q').value='';S.onlyMine=false;renderGrid();goSlide(ev.cands.findIndex(c=>c[0]===jp.dataset.jump));}else goSlide(k);return;}
 const sl=t.closest('[data-slot]');if(sl&&!sl.disabled){const i=+sl.dataset.slot;if(i===S.slot&&S.draft.rank[i]){S.draft.rank[i]='';S.dirty=true;}S.slot=i;renderPod();renderBar();return;}
 const ch=t.closest('[data-chip]');if(ch){const id=ch.dataset.chip,r=S.draft.rank;r.forEach((x,j)=>{if(x===id)r[j]='';});r[S.slot]=id;S.dirty=true;S.editing=true;const n=r.findIndex(x=>!x);S.slot=n<0?S.slot:n;renderPod();renderBar();renderSteps();return;}
 const a=t.closest('[data-adm]');
 if(a){const id=a.dataset.adm,l=S.adm.qual,i=l.indexOf(id);if(i>=0)l.splice(i,1);else if(l.length<ev.n)l.push(id);else{$('#amsg').textContent='Déjà '+ev.n+'.';return;}
  S.adm.rank=S.adm.rank.map(x=>l.includes(x)?x:'');S.admDirty=true;$('#amsg').textContent='';renderAdmin();return;}
 const ph=t.closest('[data-phase]');if(ph){await writeResults(ev,ev.results,ph.dataset.phase,'Étape enregistrée.');$('#amsg').textContent='C’est noté.';return;}
 const rp2=t.closest('[data-rmpost]');
 if(rp2){const id=rp2.dataset.rmpost;if(S.delAsk!=='post:'+id){S.delAsk='post:'+id;renderChat();return;}S.delAsk=null;if(forumMode()){try{await call('DELETE','post',{league:chatTarget(),id});await pollChat();say('Message retiré.');}catch(e){say(e.message,true);}return;}await act('DELETE','post',{id},'Message retiré.');return;}
 const tp=t.closest('[data-tpl]');if(tp){openEd(null,TEMPLATES.find(x=>x.key===tp.dataset.tpl));return;}
 const edb=t.closest('[data-edit]');if(edb){openEd(events().find(x=>x.id===edb.dataset.edit));return;}
 if(t.closest('[data-addmf]')){await act('POST','event',{ref:MF.id},'Miss France 2027 ajouté à la ligue.');return;}
 const rm=t.closest('[data-rm]');
 if(rm){const id=rm.dataset.rm;if(S.delAsk!=='ev:'+id){S.delAsk='ev:'+id;renderEvAdmin();return;}S.delAsk=null;if(await act('DELETE','event',{event:id},'Événement supprimé, avec ses pronos.'))setView(null);return;}
});
document.addEventListener('change',async e=>{
 const bn=e.target.closest('[data-bonus]');if(bn){S.draft.bonus={...S.draft.bonus,[bn.dataset.bonus]:bn.value};S.dirty=true;S.editing=true;renderBar();return;}
 const ab=e.target.closest('[data-abonus]');if(ab){S.adm.bonus={...S.adm.bonus,[ab.dataset.abonus]:ab.value};S.admDirty=true;return;}
 const s=e.target.closest('[data-aslot]');if(s){const i=+s.dataset.aslot,v=s.value;S.adm.rank=S.adm.rank.map((x,j)=>j!==i&&x===v&&v?'':x);S.adm.rank[i]=v;S.admDirty=true;renderAdmin();return;}
 if(e.target.id==='ed-format'||e.target.id==='ed-bareme'){edFormat();return;}
 const lr=e.target.closest('[data-lrule]');if(lr){await act('POST','rules',{bareme:lr.value},'Règle de la ligue : '+BAR[lr.value].name+'.');return;}
 const br=e.target.closest('[data-bar]');if(br){await act('POST','event',{id:br.dataset.bar,bareme:br.value},'Barème changé : '+BAR[br.value].name+'. Les points sont recalculés pour tout le monde.');}
});
$('#q').addEventListener('input',e=>{S.q=e.target.value;$('#run').scrollLeft=0;renderGrid();});
$('#mine').addEventListener('click',()=>{S.onlyMine=!S.onlyMine;renderGrid();});
document.addEventListener('click',e=>{const b=e.target.closest('[data-vmode]');if(!b)return;S.mode=b.dataset.vmode;if(S.mode==='list'){S.order=null;}renderGrid();renderBar();});
document.addEventListener('click',e=>{const b=e.target.closest('[data-rmv]');if(!b||b.disabled)return;const [k,id,d]=b.dataset.rmv.split('|');const arr=k==='hq'?S.hm.order:k==='hs'?S.hm.sorder:k==='s'?S.sec.order:ensureOrder(E());moveIn(k,id,arr.indexOf(id)+(+d));});
/* Glisser-déposer au doigt ou à la souris, avec défilement automatique près des bords. */
{let dg=null;
 document.addEventListener('pointerdown',e=>{const h=e.target.closest('.rh');if(!h)return;const li=h.closest('.rrow'),ol=li?.closest('.rlist');if(!ol||ol.dataset.dis)return;e.preventDefault();
  const rows=[...ol.querySelectorAll('.rrow')];dg={ol,li,rows,key:ol.dataset.rl,id:li.dataset.rid,from:rows.indexOf(li),to:rows.indexOf(li),y0:e.clientY+scrollY,mids:rows.map(r=>r.offsetTop+r.offsetHeight/2),h:li.offsetHeight+6};
  li.classList.add('drag');try{h.setPointerCapture(e.pointerId);}catch{}});
 const mv=y=>{if(!dg)return;const dy=y+scrollY-dg.y0,c=dg.mids[dg.from]+dy;let to=0;dg.mids.forEach((m,j)=>{if(j!==dg.from&&m<c)to++;});dg.to=to;
  dg.li.style.transform='translateY('+dy+'px)';dg.rows.forEach((r,j)=>{if(j===dg.from)return;const sh=dg.from<to&&j>dg.from&&j<=to?-dg.h:to<dg.from&&j>=to&&j<dg.from?dg.h:0;r.style.transform=sh?'translateY('+sh+'px)':'';});};
 document.addEventListener('pointermove',e=>{if(!dg)return;e.preventDefault();dg.lastY=e.clientY;mv(e.clientY);});
 setInterval(()=>{if(!dg||dg.lastY==null)return;const y=dg.lastY,b=innerHeight-170;if(y<90){scrollBy(0,-14);mv(y);}else if(y>b){scrollBy(0,14);mv(y);}},30);
 const end=()=>{if(!dg)return;const d=dg;dg=null;d.rows.forEach(r=>r.style.transform='');d.li.classList.remove('drag');if(d.to!==d.from)moveIn(d.key,d.id,d.to);};
 document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);}
$('#rprev').addEventListener('click',()=>goSlide(curIdx()-1));$('#rnext').addEventListener('click',()=>goSlide(curIdx()+1));
$('#run').addEventListener('scroll',()=>{clearTimeout(S.st);S.st=setTimeout(updCount,80);},{passive:true});
document.addEventListener('keydown',e=>{if(!S.data||!isSel()||S.step!==1||S.mode==='grid'||S.cur!=='jouer'||/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||''))return;if(e.key==='ArrowRight')goSlide(curIdx()+1);if(e.key==='ArrowLeft')goSlide(curIdx()-1);});
$('#prev').addEventListener('click',()=>{if(S.step>1)goStep(S.step-1);});
$('#next').addEventListener('click',async()=>{
 if(S.step<lastStep()){goStep(S.step+1);return;}
 const ev=E(),d=S.draft,nx=$('#next');nx.disabled=true;nx.textContent='…';
 const data=isSel(ev)?{qual:d.qual,rank:ev.pre?d.rank:(S.mode==='list'&&d.qual.length===ev.n?d.qual.slice(0,ev.k):[]),bonus:d.bonus}:{ans:d.ans};
 S.dirty=false;
 if(await act('POST','pick',{event:ev.id,kind:'pre',data,all:wantAll(ev)})){S.editing=false;const m=allMsg();say('C’est enregistré !'+(m||' Tu peux encore changer d’avis jusqu’à la clôture.'),false,!!m);confetti();}
 else S.dirty=true;
 render();
});
$('#rc-edit').addEventListener('click',()=>{S.editing=true;S.step=1;renderPlay();});
$('#sec-save').addEventListener('click',async()=>{
 const ev=E();$('#sec-save').disabled=true;
 const sd={second:S.sec.rank.slice()};
 if(await act('POST','pick',{event:ev.id,kind:'second',data:sd,all:wantAll(ev)})){S.sec.dirty=false;const m=allMsg();say((ev.bareme==='potes'?'Finalistes enregistrés':'2e chance enregistrée')+'.'+(m||' Croise les doigts !'),false,!!m);confetti();}
 render();
});
$('#save-res').addEventListener('click',async()=>{
 const ev=E(),r=ev.results;if(!isSel(ev))return;
 const fin=r.fin.length?r.fin:S.adm.rank.every(Boolean)?[...S.adm.rank]:[];
 const phase=ev.phase==='open'?'show':ev.phase==='show'&&ev.second&&S.adm.qual.length===ev.n&&!S.adm.rank.some(Boolean)&&!r.secDone?'second':ev.phase;
 S.admDirty=false;await writeResults(ev,{qual:S.adm.qual,fin,rank:S.adm.rank,bonus:S.adm.bonus,secDone:r.secDone||ev.phase==='show2'},phase,'Résultats envoyés.');$('#amsg').textContent='Envoyé.';
});
$('#clear-res').addEventListener('click',async()=>{
 const ev=E(),b=$('#clear-res');
 if(b.dataset.ask!=='1'){b.dataset.ask='1';b.textContent='Sûr ? Touche encore';return;}
 b.dataset.ask='';b.textContent='Tout effacer';S.admDirty=false;await writeResults(ev,{},ev.phase==='done'?'show':ev.phase,'Résultats effacés.');
});
$('#ed').addEventListener('submit',async e=>{
 e.preventDefault();const m=$('#ed-msg');let body;
 try{body=readEd();}catch(err){m.textContent=String(err);return;}
 m.textContent='Enregistrement…';
 if(S.busy)return;S.busy++;
 try{const r=await call('POST','event',{...body,league:S.lid});$('#ed').hidden=true;S.ed=null;m.textContent='';await refresh();setView(r.id);say('Événement enregistré.');}
 catch(err){m.textContent=err.message;}finally{S.busy--;}
});
$('#ed-cancel').addEventListener('click',()=>{$('#ed').hidden=true;S.ed=null;});
$('#message').addEventListener('input',e=>{const t=e.target,n=t.value.length;$('#mcount').textContent=n>300?n+' / 400':'';t.style.height='';t.style.height=Math.min(t.scrollHeight,140)+'px';});
async function sendPost(){
 const m=$('#message'),v=m.value.trim();if(!v)return;
 if(forumMode()){try{await call('POST','post',{league:chatTarget(),message:v});m.value='';$('#mcount').textContent='';m.style.height='';m.focus();await pollChat();}catch(e){say(e.message,true);}return;}
 if(await act('POST','post',{message:v})){m.value='';$('#mcount').textContent='';m.style.height='';m.focus();
  if(S.demo&&S.bots.length){const b=S.bots[Math.floor(Math.random()*S.bots.length)];setTimeout(async()=>{await S.demo('POST','post',{league:S.lid,message:DEMO_REPLIES[Math.floor(Math.random()*DEMO_REPLIES.length)]},b.token);pollChat();},1400+Math.random()*1200);}}
}
$('#postForm').addEventListener('submit',e=>{e.preventDefault();sendPost();});
$('#message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendPost();}});
$('#posts').addEventListener('scroll',e=>{const b=e.target;if(b.scrollHeight-b.scrollTop-b.clientHeight<80)$('#chat-new').hidden=true;},{passive:true});
$('#chat-new').addEventListener('click',()=>{const b=$('#posts');b.scrollTo({top:b.scrollHeight,behavior:'smooth'});$('#chat-new').hidden=true;});
$('#signup').addEventListener('submit',async e=>{
 e.preventDefault();const v=id=>$('#'+id).value.trim();
 try{const x=await call('POST','signup',{first:v('su-first'),last:v('su-last'),nick:v('su-nick'),email:v('su-email'),password:$('#su-pw').value,terms:$('#su-terms').checked,optin:$('#su-optin').checked});
  $('#su-pw').value='';await signedIn(x.token,'Compte créé, bienvenue !');}catch(err){say(err.message,true);}
});
$('#login').addEventListener('submit',async e=>{
 e.preventDefault();
 try{const x=await call('POST','login',{email:$('#li-email').value.trim(),password:$('#li-pw').value});$('#li-pw').value='';await signedIn(x.token,'Te revoilà !');}catch(err){say(err.message,true);}
});
$('#enter').addEventListener('submit',async e=>{
 e.preventDefault();
 try{const x=await call('POST','create',{name:$('#roomName').value.trim(),bareme:$('[name=rule]:checked')?.value||'potes',open:$('[name=vis]:checked')?.value==='open'});$('#roomName').value='';await loadMe();await enter(x.league);}catch(err){say(err.message,true);}
});
$('#joinf').addEventListener('submit',e=>{e.preventDefault();joinLeague();});
$('#acctf').addEventListener('submit',async e=>{
 e.preventDefault();
 try{await call('POST','account',{first:$('#ac-first').value.trim(),last:$('#ac-last').value.trim(),nick:$('#ac-nick').value.trim(),optin:$('#ac-optin').checked});document.activeElement?.blur();await loadMe();say('Compte mis à jour. Ton nouveau pseudo s’applique aux prochaines ligues.');}catch(err){say(err.message,true);}
});
$('#mydata').addEventListener('click',async()=>{
 try{const d=await call('GET','me');download('mes-donnees-qui-l-emporte.json',{exporte_le:new Date().toISOString(),compte:d.account,ligues:d.leagues});}catch(err){say(err.message,true);}
});
$('#logout').addEventListener('click',async()=>{await call('POST','logout',{}).catch(()=>{});setSession('');me=null;store.set(LAST,null);renderLobby();authTab('login');say('Tu es déconnecté de cet appareil.');});
$('#delf').addEventListener('submit',async e=>{
 e.preventDefault();
 try{await call('DELETE','account',{password:$('#del-pw').value});$('#del-pw').value='';setSession('');me=null;store.set(LAST,null);renderLobby();say('Ton compte et tes données ont été supprimés.',false,true);}catch(err){say(err.message,true);}
});
$('#demo').addEventListener('click',()=>startDemo().catch(err=>say(err.message,true)));
$('#exit').addEventListener('click',exit);
$('#chatfab').addEventListener('click',()=>{location.hash='salon';});
/* Bulle du forum déplaçable au doigt : elle se range sur le bord le plus proche et garde sa place. */
function dragFab(b){
 const FK='couronnes.fab',place=()=>{let v;try{v=JSON.parse(store.get(FK)||'null');}catch{v=null;}if(!v)return;const h=innerHeight,w=innerWidth,sz=b.offsetHeight||52;
  b.style.top=Math.min(Math.max(10,v.y*h),h-sz-70)+'px';b.style.bottom='auto';if(v.side==='l'){b.style.left='10px';b.style.right='auto';}else{b.style.right='10px';b.style.left='auto';}};
 let st=null,moved=false;
 b.addEventListener('pointerdown',e=>{st={x:e.clientX,y:e.clientY,r:b.getBoundingClientRect()};moved=false;b.setPointerCapture(e.pointerId);});
 b.addEventListener('pointermove',e=>{if(!st)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;if(!moved&&Math.hypot(dx,dy)<8)return;moved=true;b.classList.add('drag');
  b.style.left=Math.min(Math.max(0,st.r.left+dx),innerWidth-st.r.width)+'px';b.style.top=Math.min(Math.max(0,st.r.top+dy),innerHeight-st.r.height)+'px';b.style.right='auto';b.style.bottom='auto';});
 const end=()=>{if(!st)return;st=null;b.classList.remove('drag');if(!moved)return;const r=b.getBoundingClientRect();store.set(FK,JSON.stringify({side:r.left+r.width/2<innerWidth/2?'l':'r',y:r.top/innerHeight}));document.querySelectorAll('.chatfab').forEach(x=>x.dispatchEvent(new Event('fabplace')));};
 b.addEventListener('pointerup',end);b.addEventListener('pointercancel',end);
 b.addEventListener('click',e=>{if(moved){e.stopImmediatePropagation();e.preventDefault();moved=false;}},true);
 b.addEventListener('fabplace',place);addEventListener('resize',place);place();
}
// La bulle n'est plus déplaçable : le forum est une barre dépliante au-dessus du menu du bas.
$('#chclose').addEventListener('click',()=>{if(S.fromHome){S.fromHome=false;exit();return;}location.hash=S.back||'jouer';});
$('#homefab').addEventListener('click',()=>{if(!me?.public)return;S.fromHome=true;enter(me.public.id,'salon');});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-inv]');if(!b)return;const x=invite();if(!x)return;
 if(b.dataset.inv==='wa'){$('#share').click();return;}
 try{await navigator.clipboard.writeText(x.url);say('Lien copié. Code : '+x.code+'.');}catch{say('Voici ton lien : '+x.url+' (code '+x.code+')');}});
$('#lswitch').addEventListener('change',e=>{if(e.target.value&&e.target.value!==S.lid)enter(e.target.value);});
$('#copy').addEventListener('click',async()=>{const x=invite();if(!x)return;try{await navigator.clipboard.writeText(x.url);say('Lien de la ligue copié. Tu peux aussi donner le code '+x.code+'.');}catch{say('Voici ton lien : '+x.url+' (code '+x.code+')',false,true);}});
$('#share').addEventListener('click',()=>{const x=invite();if(x)window.open('https://wa.me/?text='+encodeURIComponent(x.msg),'_blank','noopener,noreferrer');});
addEventListener('hashchange',()=>{if(!S.data)return;route();render();scrollTo(0,0);});

$('#alert').addEventListener('click',()=>{$('#alert').hidden=true;});
/* ---------- Page d'accueil animée ---------- */
const FAKE=[['Camille','#ef1a3a'],['Lou','#1637d4'],['Sam','#7a3cff'],['Inès','#ffb000'],['Hugo','#22c993']];
let fake=FAKE.map(([n,c],i)=>({n,c,p:20-i*3}));
function fakeTick(){
 if($('#landing').hidden)return;
 fake.forEach(x=>{x.p+=Math.floor(Math.random()*7);});fake.sort((a,b)=>b.p-a.p);
 const ol=$('#fakelb');
 if(!ol.children.length)ol.innerHTML=FAKE.map(([n])=>'<li data-n="'+n+'"></li>').join('');
 fake.forEach((x,i)=>{const li=ol.querySelector('[data-n="'+x.n+'"]');li.style.transform='translateY('+(i*58)+'px)';
  li.innerHTML='<span class="fr">'+(i===0?'👑':i+1)+'</span><span class="av" style="background:'+x.c+'">'+x.n[0]+'</span><b>'+x.n+'</b><em>'+x.p+'<small> pts</small></em>';});
}
const io='IntersectionObserver' in window?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}}),{threshold:.15}):null;
document.querySelectorAll('.rv').forEach((el,i)=>{el.style.transitionDelay=(i%4)*80+'ms';if(io)io.observe(el);else el.classList.add('in');});
fakeTick();setInterval(fakeTick,2200);
setInterval(()=>{if(!S.data&&!me&&!$('#lobby').hidden)renderHead();},1000);
document.addEventListener('click',e=>{if(e.target.closest('[data-demo]'))startDemo().catch(err=>say(err.message,true));});

/* ---------- 👑 Mes Miss : mes 2 votes du général (Règle 1 en live, Règle 2 Express), recopiables dans mes ligues de la même règle ---------- */
const HMR={potes:{lid:()=>me.public?.id,t:'🔴 Règle 1 · en live'},express:{lid:()=>'__pub_express__',t:'⚡ Règle 2 · Express'}};
async function loadHomeMiss(){
 if(!me?.public)return;S.hmr='potes';const rule=S.hmr,lid=HMR[rule].lid();
 document.querySelectorAll('[data-hmr]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hmr===rule)));
 try{const d=await call('GET','state',{league:lid});if(lid==='__pub_express__'&&!(me.pubs||[]).includes(lid))me.pubs=[...(me.pubs||[]),lid];
  const row=d.events.find(e=>e.global);if(!row){$('#hm-list').innerHTML='<p class="mute">Pas d’événement en ce moment.</p>';return;}
  const ev=resolve({...row,bareme:rule});ev.global=true;const p=d.mine?.[row.id]||null,all=ev.cands.map(c=>c[0]),ok=ORDK(ev)+':'+rule;
  let saved=[];try{saved=JSON.parse(store.get(ok)||'[]');}catch{}
  const same=S.hm&&S.hm.ev.id===ev.id&&S.hm.rule===rule&&S.hm.dirty;
  const q=(p?.qual||[]).filter(id=>all.includes(id));
  // Express : mon top 5 d'abord (dans l'ordre), puis le reste de mes 12.
  const q2=rule==='express'&&p?.rank?.length?[...p.rank.filter(x=>q.includes(x)),...q.filter(x=>!p.rank.includes(x))]:q;
  const rest=saved.filter(id=>all.includes(id)&&!q2.includes(id));
  const order=same?S.hm.order:[...q2,...rest,...all.filter(id=>!q2.includes(id)&&!rest.includes(id))];
  const r=ev.results,sv=(p?.second||[]).filter(x=>r.qual.includes(x)),pq=q.filter(x=>r.qual.includes(x)&&!sv.includes(x));
  const sorder=same&&S.hm.sorder?.length?S.hm.sorder:sv.length===ev.k?[...sv]:[...sv,...pq,...r.qual.filter(x=>!sv.includes(x)&&!pq.includes(x))];
  S.hm={ev,rule,lid,p,order,sorder,ok,sel:same&&S.hm.sel?S.hm.sel:new Set(q),dirty:same,now:d.now,base:Date.now()};renderHomeMiss();
 }catch(e){$('#hm-list').innerHTML='<p class="mute">'+esc(e.message)+'</p>';}
}
function renderHomeMiss(){
 const H=S.hm;if(!H)return;const ev=H.ev,t=H.now+Date.now()-H.base,ex=H.rule==='express',tour2=!ex&&secOpen(ev,t),open=tour2||!isLocked(ev,t);
 const mk=new Set(H.p?.qual||[]),o=sameRule(H.rule,H.lid);
 {const rx=$('#hm-rx');if(rx.dataset.k!==H.rule){rx.dataset.k=H.rule;rx.innerHTML=ruleX(H.rule,{mini:true});}}
 $('#hm-sub').innerHTML=(ex?'<b>Avant 22 h</b> : donne ton top 12 dans l’ordre, du 1er au 12e. Tes <b>'+ev.k+' premières</b> sont ton podium (Miss France, puis ses dauphines). À 22 h, c’est figé.'
  :tour2?'<span class="ordwarn">⚠️ À METTRE DANS L’ORDRE : 1re = Miss France, puis 2e, 3e, 4e, 5e</span>'+(H.sorder.length===ev.k?'<span class="ordlock">🔒 Tu as déjà validé tes '+ev.k+' Miss : tu peux seulement changer leur <b>ordre</b> avec ▲▼, puis ✅ Valider.</span>':'')+'<b>Tour 2</b> : les '+ev.results.qual.length+' sont tombées ! '+(ev.results.secUntil?'<b class="secleft">⏳ Tu as jusqu’à '+hhmm(ev.results.secUntil)+' ('+Math.max(1,Math.ceil((ev.results.secUntil-t)/6e4))+' min)</b>. ':'')+'Classe-les : tes <b>'+ev.k+' premières</b> sont tes finalistes, dans l’ordre. <span style="color:#22a55a;font-weight:800">Vert</span> = dans tes 12, <span style="color:#6b7080;font-weight:800">gris</span> = pas dans tes 12.'
  :'<b>En live, jusqu’à '+hhmm(ev.lockAt)+'</b> (ou l’annonce des 12) : donne ton top 12, tu peux le changer pendant l’émission. <b>L’ordre de tes 12 ne compte pas</b> pour les points : mets juste tes favorites en haut, ça préparera ton top 5.')+(open?'':'<br><b>C’est fermé pour ce vote.</b>')+(!tour2&&!ex&&open?'<span class="hmwarn">⚠️ Attention : '+hhmm(ev.lockAt)+' est une heure <b>estimée</b> (annonce des 12 à la télé), ça peut fermer plus tôt. Par sécurité, valide tes 12 avant '+hhmm(ev.lockAt-15*6e4)+'.</span>':'');
 $('#hm-list').innerHTML=tour2?rankList(H.sorder,ev,{cut:ev.results.qual.length,gold:ev.k,key:'hs',goldTxt:'👑 Ton top '+ev.k+' (finalistes)',restTxt:'La suite',mark:mk.size?mk:null})
  :ex?rankList(H.order,ev,{cut:ev.n,gold:ex?ev.k:0,dis:!open,key:'hq',goldTxt:'👑 Ton podium',restTxt:'Qualifiées'})
  :'<div class="pkc"><b>'+H.sel.size+'/'+ev.n+'</b> '+(H.sel.size<ev.n?'choisies : touche encore '+(ev.n-H.sel.size)+' Miss':'✅ tes '+ev.n+' sont prêtes, valide !')+'</div><div class="pkg">'+ev.cands.map(c=>c[0]).map(id=>'<button type="button" class="pk'+(H.sel.has(id)?' on':'')+'" data-hpick="'+esc(id)+'"'+(open?'':' disabled')+' aria-pressed="'+H.sel.has(id)+'">'+(H.sel.has(id)?'✓ ':'')+esc(nm(id,ev))+'</button>').join('')+'</div>';
 $('#hm-act').hidden=!open;const g=$('#hm-all').closest('label');g.hidden=!o.length;
 if(!H.allSet){$('#hm-all').checked=true;H.allSet=true;}
 $('#hm-alln').textContent=o.length+' ligue'+(o.length>1?'s':'');
 if(!tour2&&!ex)$('#hm-save').classList.toggle('wait',H.sel.size!==ev.n);
 $('#hm-save').textContent=(tour2?'✅ Valider mon top '+ev.k:!ex&&H.sel.size!==ev.n?'Choisis tes 12 ('+H.sel.size+'/'+ev.n+')':'✅ Valider mes 12')+(!tour2&&!ex&&H.sel.size!==ev.n?'':o.length&&$('#hm-all').checked?' (général + '+o.length+' ligue'+(o.length>1?'s':'')+')':' (général)');
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-hmr]');if(!b)return;S.hmr=b.dataset.hmr;S.hm=null;$('#hm-res').innerHTML='';$('#hm-list').innerHTML='<p class="mute">Chargement…</p>';loadHomeMiss();});
$('#hm-save').addEventListener('click',async()=>{
 const H=S.hm;if(!H)return;const ev=H.ev,ex=H.rule==='express',tour2=!ex&&secOpen(ev,now()),b=$('#hm-save');b.disabled=true;
 try{
  if(!tour2&&!ex){if(H.sel.size!==ev.n){say('Choisis encore '+(ev.n-H.sel.size)+' Miss (il en faut '+ev.n+').',true);return;}H.order=[...H.order.filter(x=>H.sel.has(x)),...H.order.filter(x=>!H.sel.has(x))];}
  const data=tour2?{second:H.sorder.slice(0,ev.k)}:{qual:H.order.slice(0,ev.n),rank:ex?H.order.slice(0,ev.k):[],bonus:H.p?.bonus||{}};
  const all=$('#hm-all').checked&&!$('#hm-all').closest('label').hidden;
  const r=await call('POST','pick',{league:H.lid,event:ev.id,kind:tour2?'second':'pre',data,all});
  if(!tour2)store.set(H.ok,JSON.stringify(H.order));
  H.dirty=false;confetti();
  const msg='<div class="hmok"><b>✅ C’est enregistré !</b><br>Classement général'+(all&&r.copied?' + '+r.copied+' ligue'+(r.copied>1?'s':''):'')+' à jour. Tu peux changer jusqu’à la clôture.'+(r.failed?.length?'<br>⛔ Fermé : '+esc(r.failed.join(', '))+'.':'')+'</div>';
  await loadMe().catch(()=>{});homeTab('miss');$('#hm-res').innerHTML=msg;
 }catch(e){say(e.message,true);}finally{b.disabled=false;}
});

/* ---------- Mot de passe oublié ---------- */
$('#forgot-open').addEventListener('click',()=>{$('#login').hidden=true;$('#forgot').hidden=false;$('#fg-done').hidden=true;$('#fg-email').value=$('#li-email').value.trim();$('#fg-email').focus();});
$('#forgot-back').addEventListener('click',()=>authTab('login'));
$('#forgot').addEventListener('submit',async e=>{e.preventDefault();
 try{const x=await call('POST','forgot',{email:$('#fg-email').value.trim()});const d=$('#fg-done');d.hidden=false;
  d.textContent=x.mail?'✅ C’est envoyé : si un compte existe avec cet e-mail, tu vas recevoir un lien (regarde aussi dans les courriers indésirables).':'✅ Demande enregistrée : l’organisateur va t’envoyer un lien par e-mail pour choisir un nouveau mot de passe.';}catch(err){say(err.message,true);}});
const resetTok=location.hash.match(/^#reset=([0-9a-f]{64})$/)?.[1];
if(resetTok)history.replaceState(null,'',location.pathname);
$('#resetpw').addEventListener('submit',async e=>{e.preventDefault();
 try{const x=await call('POST','reset',{token:resetTok,password:$('#rs-pw').value});$('#rs-pw').value='';await signedIn(x.token,'Mot de passe changé : te voilà connecté !');}catch(err){say(err.message,true);}});
/** Lien « mailto » : ouvre l'appli e-mail du téléphone avec le message prêt. */
const mailto=(to,sub,body)=>'mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent(sub)+'&body='+encodeURIComponent(body);
const SITE=location.origin;
async function loadTeam(){
 try{const d=await call('GET','admins');
  $('#admlist').innerHTML=(d.admins.map(a=>'<li><div class="olg"><b>'+esc(a.first+' '+a.last)+'</b><span>'+esc(a.email)+'</span></div>'+(d.main?'<button class="btn ghost sm" type="button" data-admrm="'+esc(a.email)+'">Retirer</button>':'')+'</li>').join(''))||'<li class="mute">Aucun autre administrateur pour l’instant.</li>';
  S.mailOn=d.mail;
  $('#rsinfo').textContent=d.mail?'Les liens partent tout seuls par e-mail. Tu peux aussi en créer un ici.':'Quand un joueur demande un nouveau mot de passe, il apparaît ici : crée le lien et envoie-le-lui par e-mail (ton appli e-mail s’ouvre avec le message prêt).';
  const r=await call('GET','resets');const n=$('#rsn');n.hidden=!r.requests.length;n.textContent=r.requests.length;
  $('#rslist').innerHTML=r.requests.map(x=>'<li><div class="olg"><b>'+esc(x.first+' '+x.last)+'</b><span>'+esc(x.email)+' · '+new Date(x.at).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'</span></div><button class="btn sm" type="button" data-rsmk="'+esc(x.email)+'">Créer le lien</button></li>').join('')||'<li class="mute">Aucune demande en attente.</li>';
 }catch(e){$('#admmsg').innerHTML='<p class="mute">'+esc(e.message)+'</p>';}
}
const admInvite=email=>mailto(email,'Rejoins l’équipe de « Qui l’emporte ? »','Salut !\n\nJe voudrais te mettre administrateur de « Qui l’emporte ? », notre jeu de pronos Miss France.\n\n1. Crée ton compte avec cette adresse e-mail ('+email+') : '+SITE+'\n2. Préviens-moi, je t’ajoute en administrateur.\n\nMerci !');
$('#admadd').addEventListener('submit',async e=>{e.preventDefault();const email=$('#adm-email').value.trim(),m=$('#admmsg');
 try{const x=await call('POST','admins',{email});$('#adm-email').value='';
  m.innerHTML='<p class="okmsg">✅ '+esc(x.name)+' est administrateur.'+(x.mailed?' Un e-mail l’a prévenu.':'')+'</p>'+(x.mailed?'':'<a class="btn ghost sm" href="'+esc(mailto(email,'Tu es administrateur de « Qui l’emporte ? »','Salut !\n\nTu es maintenant administrateur de « Qui l’emporte ? ». Connecte-toi avec ton compte : l’onglet 👑 Admin apparaît en bas de l’écran.\n'+SITE))+'">✉️ Le prévenir par e-mail</a>');loadTeam();}
 catch(err){if(err.status===404)m.innerHTML='<p class="mute">Pas encore de compte avec <b>'+esc(email)+'</b>. Envoie-lui l’invitation, puis ajoute-la quand son compte est créé.</p><a class="btn sm" href="'+esc(admInvite(email))+'">✉️ Envoyer l’invitation par e-mail</a>';else m.innerHTML='<p class="mute">'+esc(err.message)+'</p>';}});
async function makeLink(email){const m=$('#rsmsg');
 try{const x=await call('POST','resetlink',{email});
  m.innerHTML='<div class="rslink"><p>'+(x.mailed?'✅ Lien envoyé par e-mail à <b>'+esc(x.email)+'</b>.':'Lien prêt pour <b>'+esc(x.email)+'</b> (valable 48 h) :')+'</p><input readonly value="'+esc(x.link)+'"><div class="acts"><a class="btn sm" href="'+esc(mailto(x.email,x.subject,x.text))+'">✉️ Envoyer par e-mail</a><button class="btn ghost sm" type="button" data-copy="'+esc(x.link)+'">Copier le lien</button></div></div>';loadTeam();}
 catch(err){m.innerHTML='<p class="mute">'+esc(err.message)+'</p>';}}
$('#rsmake').addEventListener('submit',e=>{e.preventDefault();makeLink($('#rs-email').value.trim());});
document.addEventListener('click',async e=>{
 const mk=e.target.closest('[data-rsmk]');if(mk){makeLink(mk.dataset.rsmk);return;}
 const cp=e.target.closest('[data-copy]');if(cp){try{await navigator.clipboard.writeText(cp.dataset.copy);say('Lien copié.');}catch{say('Copie impossible : sélectionne le lien.',true);}return;}
 const rm=e.target.closest('[data-admrm]');if(rm){if(!confirm('Retirer '+rm.dataset.admrm+' des administrateurs ?'))return;try{await call('POST','admins',{email:rm.dataset.admrm,remove:true});loadTeam();}catch(err){say(err.message,true);}}
});

/* ---------- Admin : contrôle « mêmes choix dans toutes mes ligues » ---------- */
const STL={incomplete:'✋ top 5 manquant (Express)',ok:'✅ à jour',copied:'✅ à jour',todo:'⚠️ à rattraper',fixed:'🔧 rattrapé',closed:'⛔ fermé (fait trop tard)'};
async function allCheck(fix){const box=$('#allres');box.innerHTML='<p class="mute">…</p>';
 try{const d=await call(fix?'POST':'GET','allcheck',fix?{fix:true}:undefined);
  const bad=d.players.filter(p=>p.leagues.some(x=>x.st!=='ok'&&x.st!=='copied'));
  box.innerHTML='<p><b>'+d.players.length+'</b> joueur'+(d.players.length>1?'s ont':' a')+' utilisé l’option · <b>'+d.ok+'</b> ligue'+(d.ok>1?'s':'')+' à jour'+(d.todo?' · <b>'+d.todo+'</b> à rattraper':'')+(d.fixed?' · <b>'+d.fixed+'</b> rattrapée'+(d.fixed>1?'s':''):'')+(d.closed?' · '+d.closed+' fermée'+(d.closed>1?'s':''):'')+'</p>'+
   (d.todo?'<button class="btn sm" type="button" id="allfix">🔧 Tout rattraper</button>':'<p class="okmsg">Tout est comptabilisé.</p>')+
   (bad.length?'<ul class="oul">'+bad.map(p=>'<li><details><summary><b>'+esc(p.nick||p.name)+'</b><span>'+esc(p.name)+'</span></summary><div class="od">'+p.leagues.map(x=>esc(x.name)+' : '+STL[x.st]).join('<br>')+'</div></details></li>').join('')+'</ul>':'');
 }catch(e){box.innerHTML='<p class="mute">'+esc(e.message)+'</p>';}}
document.addEventListener('click',e=>{if(e.target.closest('#allchk'))allCheck(false);if(e.target.closest('#allfix')){if(confirm('Recopier les pronos manquants dans les ligues concernées ?'))allCheck(true);}});

/* ---------- Démarrage ---------- */
const ref=location.hash.match(/^#join=([A-Za-z0-9-]{12,18})$/)?.[1];
if(ref)history.replaceState(null,'',location.pathname);
(async()=>{
 if(session)document.body.classList.add('boot');
 try{await boot();}finally{document.body.classList.remove('boot');}
})();
async function boot(){
 if(resetTok){renderLobby();$('#signup').hidden=true;$('#login').hidden=true;$('#resetpw').hidden=false;$('#auth .tabs').hidden=true;$('#rs-pw').focus();say('Choisis ton nouveau mot de passe.',false,true);return;}
 if(!session){if(ref){S.pendingCode=ref.toUpperCase();say('Tu as reçu une invitation. Crée ton compte (ou connecte-toi) pour rejoindre la ligue.',false,true);}renderLobby();return;}
 await loadMe();if(!me)return;
 if(ref){$('#code').value=ref.toUpperCase();await joinLeague();return;}
 // Après un rechargement sur un onglet de la ligue, on y retourne directement.
 const last=store.get(LAST);if(last&&views.includes(location.hash.slice(1))&&(me.leagues.some(l=>l.id===last)||(me.publics||[]).some(p=>p.id===last)))await enter(last);
}
setInterval(()=>{if(S.data&&S.cur==='jouer'){const ev=E();if(ev&&ev.phase==='open'&&ev.lockAt-now()<36e5){cd();renderChrono();}}},1000);
setInterval(()=>{if(!S.data)return;cd();if(S.cur==='jouer'&&!S.dirty)renderPlay();},30000);
// Rafraîchissement : toutes les 15-23 s dans une ligue entre amis, toutes les 30-45 s dans la ligue générale (des dizaines de milliers de joueurs).
let lastRefresh=0;const JIT=Math.random();setInterval(()=>{if(!S.data||S.demo||document.hidden||S.busy)return;const gap=S.data.league?.public?30000+JIT*15000:15000+JIT*8000;if(Date.now()-lastRefresh<gap)return;lastRefresh=Date.now();refresh().catch(()=>{});},5000+Math.floor(Math.random()*3000));
let chatTick=0;setInterval(()=>{chatTick++;if(S.cur==='salon'||chatTick%7===0)pollChat();},3000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.data&&!S.demo)refresh().catch(()=>{});});

document.addEventListener('change',e=>{if(e.target.name==='rule')$('#rule-x').innerHTML=ruleX(e.target.value);});

/* ---------- Espace équipe : liste des joueurs ---------- */
async function loadUsers(){try{const d=await call('GET','users');S.users=d.users;S.allLeagues=d.leagues||[];renderUsers();}catch(e){$('#ousers').innerHTML='<p class="mute">'+esc(e.message)+'</p>';}}
function renderUsers(){
 const u=S.users||[],L=S.allLeagues||[],t=Date.now(),day=864e5,q=($('#osearch').value||'').trim().toLowerCase(),ol=S.olist||'';
 const n=(x,k)=>(k?'<button type="button" class="ostat'+(ol===k?' on':'')+'" data-olist="'+k+'">':'<div>')+'<b>'+x[0]+'</b><span>'+x[1]+(k?' '+(ol===k?'▴':'▾'):'')+'</span>'+(k?'</button>':'</div>');
 $('#ostats').innerHTML=n([u.length,'inscrits'],'u')+n([L.length,'ligues créées'],'l')+[[u.filter(x=>t-x.created<day).length,'inscrits 24 h'],[u.filter(x=>t-x.created<7*day).length,'inscrits 7 jours'],[u.filter(x=>!x.leagues).length,'sans ligue privée'],[u.filter(x=>x.optin).length,'OK e-mails']].map(x=>n(x)).join('');
 $('#osearch').hidden=ol!=='u';
 const d=x=>new Date(x).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'});
 if(ol==='u'){const rows=u.filter(x=>!q||(x.nick+' '+x.first+' '+x.last+' '+x.email+' '+(x.leagueNames||[]).join(' ')).toLowerCase().includes(q));
  $('#ousers').innerHTML='<p class="mute oh">Touche un nom pour voir le détail.</p><ul class="oul">'+(rows.slice(0,2000).map(x=>'<li><details><summary><b>'+esc(x.nick||'—')+'</b><span>'+esc(x.first)+' '+esc(x.last)+'</span></summary><div class="od">'+esc(x.email)+'<br>Inscrit le '+d(x.created)+'<br>Ligues : '+(x.leagueNames?.length?esc(x.leagueNames.join(', ')):'aucune')+'<br>E-mails : '+(x.optin?'oui':'non')+'</div></details></li>').join('')||'<li class="mute">Personne.</li>')+'</ul>';}
 else if(ol==='l')$('#ousers').innerHTML='<ul class="oul">'+L.slice().sort((a,b)=>b.players-a.players).map(l=>'<li><div class="olg"><b>'+esc(l.name)+'</b><span>'+esc(BAR[l.rule]?.name||l.rule)+' · '+l.players+' joueur'+(l.players>1?'s':'')+'</span></div></li>').join('')+'</ul>';
 else $('#ousers').innerHTML='<p class="mute oh">Touche « inscrits » ou « ligues créées » pour voir la liste.</p>';
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-olist]');if(!b)return;S.olist=S.olist===b.dataset.olist?'':b.dataset.olist;renderUsers();});
function usersCSV(){
 const c=v=>{let t=String(v??'');if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
 const lines=['pseudo;prenom;nom;email;accepte_emails;inscrit_le;nb_ligues;ligues',...(S.users||[]).map(x=>[x.nick,x.first,x.last,x.email,x.optin?'oui':'non',new Date(x.created).toLocaleString('fr-FR'),x.leagues,(x.leagueNames||[]).join(' | ')].map(c).join(';'))];
 const u=URL.createObjectURL(new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=u;a.download='joueurs-qui-l-emporte.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
$('#osearch').addEventListener('input',renderUsers);
$('#orefresh').addEventListener('click',loadUsers);
$('#ocsv').addEventListener('click',usersCSV);
document.addEventListener('click',async e=>{
 if(!e.target.closest('[data-shareapp]'))return;
 const url=location.origin+'/',text='Viens jouer avec moi à Qui l’emporte ? 👑 Pronos Miss France 2027 entre potes, gratuit. Crée ton compte en 30 secondes : ';
 if(navigator.share){try{await navigator.share({title:'Qui l’emporte ?',text,url});return;}catch(err){if(err?.name==='AbortError')return;}}
 window.open('https://wa.me/?text='+encodeURIComponent(text+url),'_blank','noopener,noreferrer');
});

document.addEventListener('click',e=>{const b=e.target.closest('[data-chat]');if(!b||!S.data)return;S.chatLid=b.dataset.chat;$('#posts').dataset.last='';renderChat();pollChat();b.scrollIntoView({inline:'center',block:'nearest'});});

setInterval(()=>{if(me&&!S.data&&!S.demo&&!document.hidden&&!$('#lobby').hidden)loadMe().catch(()=>{});},20000);
setInterval(async()=>{if(!me||!S.data||S.demo||document.hidden)return;try{const m=await call('GET','me');if(!S.data)return;me=m;renderUnread();if(S.cur==='salon')renderChat();}catch{}},20000);
// Toucher le fond grisé ferme la bulle du forum.
document.addEventListener('click',e=>{if(e.target===document.body&&!$('#v-salon').hidden)$('#chclose')?.click();});
// Hauteur réelle du menu du bas, pour poser la barre du forum juste au-dessus.
{const g=$('#gnav'),set=()=>document.documentElement.style.setProperty('--navh',(g&&!g.hidden?g.offsetHeight:0)+'px');if(g&&window.ResizeObserver)new ResizeObserver(set).observe(g);addEventListener('resize',set);setInterval(set,1500);set();}
// Voile gris du forum : piloté par une classe (certains téléphones ne rafraîchissent pas :has() à la fermeture).
{const v=$('#v-salon'),sync=()=>document.body.classList.toggle('forum-open',!!v&&!v.hidden&&!$('#arena').hidden);if(v){new MutationObserver(sync).observe(v,{attributes:true,attributeFilter:['hidden']});new MutationObserver(sync).observe($('#arena'),{attributes:true,attributeFilter:['hidden']});}addEventListener('hashchange',sync);sync();}

// Forum dans la barre du bas : dans une ligue, ouvre son forum ; à l'accueil, le forum général. Pastille = messages non lus.
document.addEventListener('click',e=>{if(!e.target.closest('#gnav [data-forum]'))return;
 if(S.data&&!$('#arena').hidden){if(S.cur==='salon'){$('#chclose').click();return;}location.hash='salon';return;}
 if(me?.public){S.fromHome=true;enter(me.public.id,'salon');}});
setInterval(()=>{const t=$('#t-forum');if(!t)return;let n=0;
 if(S.data&&!$('#arena').hidden){const u=$('#unread2');n=u&&!u.hidden?parseInt(u.textContent)||1:0;}else if(me)n=me.leagues.filter(lgUnread).length;
 t.hidden=!n;t.textContent=n>9?'9+':String(n);
 document.querySelector('#gnav [data-forum]')?.setAttribute('aria-selected',String(S.cur==='salon'&&!!S.data&&!$('#v-salon').hidden));},1000);

// Retirer un membre (organisateur de la ligue), avec confirmation.
document.addEventListener('click',async e=>{
 const a=e.target.closest('[data-kickask]');if(a){S.kickAsk=a.dataset.kickask;renderRuleBox();return;}
 if(e.target.closest('[data-kickno]')){S.kickAsk='';renderRuleBox();return;}
 const k=e.target.closest('[data-kick]');if(k){k.disabled=true;S.kickAsk='';await act('POST','kick',{member:k.dataset.kick},'Joueur retiré de la ligue.');}
});

/* Affichage clair / sombre au choix (sinon comme le téléphone). */
function applyTheme(t){const r=document.documentElement;if(t)r.dataset.theme=t;else delete r.dataset.theme;
 const dark=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;const b=$('#thbtn');if(b)b.textContent=dark?'☀️ Mode clair':'🌙 Mode sombre';
 document.querySelectorAll('[data-theme-set]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.themeSet===(t||''))));}
const thGet=()=>{try{return localStorage.getItem('qle-theme')||'';}catch{return '';}};
const thSet=t=>{try{t?localStorage.setItem('qle-theme',t):localStorage.removeItem('qle-theme');}catch{}applyTheme(t);};
applyTheme(thGet());
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>applyTheme(thGet()));
$('#thbtn')?.addEventListener('click',()=>{const t=thGet(),dark=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;thSet(dark?'light':'dark');});
document.addEventListener('click',e=>{const b=e.target.closest('[data-theme-set]');if(b)thSet(b.dataset.themeSet);});

/* Raccourcis : ✕ sort une Miss de tes 12 (elle passe 13e), ＋ la remet dans tes 12 (en 12e, la 12e d'avant sort). */
document.addEventListener('click',e=>{const b=e.target.closest('[data-rto]');if(!b)return;const [k,id,to]=b.dataset.rto.split('|');moveIn(k,id,+to);});

/* Choix des 12 : un clic pour cocher ou décocher une Miss. */
document.addEventListener('click',e=>{const b=e.target.closest('[data-hpick]');if(!b||b.disabled)return;const H=S.hm;if(!H)return;const id=b.dataset.hpick,n=H.ev.n;
 if(H.sel.has(id))H.sel.delete(id);else{if(H.sel.size>=n){say('Tu as déjà tes '+n+' : enlève-en une d’abord (touche-la).',true);return;}H.sel.add(id);}
 H.dirty=true;const y=scrollY;renderHomeMiss();scrollTo(0,y);});

/* Admin : sauvegarde des votes (téléchargement, vérification, restauration depuis le journal). */
async function bakCheck(fix){const box=$('#bakres');box.innerHTML='<p class="mute">…</p>';
 try{const d=await call(fix?'POST':'GET','restore',fix?{fix:true}:undefined);
  box.innerHTML='<p><b>'+d.ok+'</b> vote'+(d.ok>1?'s':'')+' identique'+(d.ok>1?'s':'')+' au journal'+(d.diff?' · <b style="color:#d6203a">'+d.diff+' différent'+(d.diff>1?'s':'')+'</b>':' ✅')+(d.fixed?' · <b style="color:#22a55a">'+d.fixed+' remis</b>':'')+(d.gone?' · '+d.gone+' joueur'+(d.gone>1?'s':'')+' parti'+(d.gone>1?'s':''):'')+'</p>'
   +(d.list.length?'<ul class="mute">'+d.list.map(x=>'<li>'+esc(x.nick)+' · '+esc(x.league)+' · '+(x.st==='fixed'?'✅ remis':x.st==='failed'?'⛔ échec':'à remettre')+'</li>').join('')+'</ul>':'')
   +(d.diff&&!fix?'<button class="btn sm danger" type="button" id="bakfix">♻️ Remettre les '+d.diff+' vote'+(d.diff>1?'s':'')+' du journal</button>':'');
 }catch(e){box.innerHTML='<p class="mute">'+esc(e.message)+'</p>';}
}
async function bakDownload(){const box=$('#bakres');box.innerHTML='<p class="mute">Préparation…</p>';
 try{const d=await call('GET','backup');const blob=new Blob([JSON.stringify(d,null,1)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download='sauvegarde-votes-'+new Date(d.at).toISOString().slice(0,16).replace(/[:T]/g,'-')+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  box.innerHTML='<p>✅ Téléchargé : <b>'+d.counts.current+'</b> votes actuels, <b>'+d.counts.log+'</b> lignes de journal.</p>';
 }catch(e){box.innerHTML='<p class="mute">'+esc(e.message)+'</p>';}
}
document.addEventListener('click',e=>{if(e.target.closest('#bakdl'))bakDownload();if(e.target.closest('#bakchk'))bakCheck(false);if(e.target.closest('#bakfix')&&confirm('Remettre ces votes tels qu’ils sont dans le journal ?'))bakCheck(true);});

/* Admin : saisir le top 5 d'un joueur. */
const APK={};
async function apkLeagues(){const sel=$('#apk-l');if(!sel||sel.dataset.ok)return;try{const d=await call('GET','leagues');sel.dataset.ok='1';
 sel.innerHTML='<option value="">Choisis la ligue…</option><option value="'+esc(d.general.id)+'">Ligue générale</option>'+d.leagues.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.name)+' ('+l.players+')</option>').join('');}catch(e){$('#apk-box').textContent=e.message;}}
async function apkLoad(){const lid=$('#apk-l').value,box=$('#apk-box');if(!lid){box.innerHTML='';return;}box.innerHTML='<p class="mute">…</p>';
 try{const d=await call('GET','adminpick',{league:lid});Object.assign(APK,{d,member:'',sel:[]});apkRender();}catch(e){box.innerHTML='<p class="mute">'+esc(e.message)+'</p>';}}
function apkRender(){const {d}=APK,box=$('#apk-box');const N=Object.fromEntries(d.cands),nm2=id=>N[id]||id,t2=d.ann.length===12;APK.mode=APK.mode||(t2?'s':'q');if(!t2)APK.mode='q';
 let h='<div class="chrow"><select id="apk-m" aria-label="Joueur"><option value="">Choisis le joueur…</option>'+d.players.map(p=>'<option value="'+esc(p.member)+'"'+(p.member===APK.member?' selected':'')+'>'+esc(p.nick)+' · '+(p.qual.length?'12 ✓':'⏳ pas de 12')+(t2?' · '+(p.second.length?'top 5 ✓':'⏳ pas de top 5'):'')+'</option>').join('')+'</select></div>';
 const p=d.players.find(x=>x.member===APK.member);
 if(p){const q=APK.mode==='q',need=q?12:d.k,list=q?d.cands.map(c=>c[0]):d.ann;
  h+='<div class="chrow"><button type="button" class="btn sm'+(q?'':' ghost')+'" data-apkmode="q">Ses 12</button>'+(t2?'<button type="button" class="btn sm'+(q?' ghost':'')+'" data-apkmode="s">Son top 5</button>':'')+'</div>'
  +'<p class="mute">Actuel : '+(q?(p.qual.length?p.qual.map(id=>esc(nm2(id))).join(', '):'rien'):(p.second.length?p.second.map((id,i)=>(i+1)+'. '+esc(nm2(id))).join(' · '):'rien'))+'</p>'
  +'<p><b>'+(q?'Touche ses 12 Miss':'Touche ses 5 Miss dans l’ordre')+'</b> ('+APK.sel.length+'/'+need+')'+(q&&!APK.sel.length&&p.qual.length?' · <button type="button" class="btn ghost sm" data-apkcopy>Partir de ses 12 actuelles</button>':'')+'</p><div class="pkg">'+list.map(id=>{const i=APK.sel.indexOf(id);return '<button type="button" class="pk'+(i>=0?' on':'')+'" data-apk="'+esc(id)+'">'+(i>=0?(q?'✓ ':(i+1)+'. '):'')+esc(nm2(id))+(!q&&p.qual.includes(id)?' <small>★ dans ses 12</small>':'')+'</button>';}).join('')+'</div>'
  +'<button class="btn sm" type="button" id="apk-save"'+(APK.sel.length===need?'':' disabled')+'>✅ Enregistrer '+(q?'les 12':'le top 5')+' de '+esc(p.nick)+'</button>';}
 box.innerHTML=h;}
document.addEventListener('change',e=>{if(e.target.id==='apk-l')apkLoad();if(e.target.id==='apk-m'){APK.member=e.target.value;APK.sel=[];APK.mode='';apkRender();}});
document.addEventListener('toggle',e=>{if(e.target.id==='admapk'&&e.target.open)apkLeagues();},true);
document.addEventListener('click',async e=>{const b=e.target.closest('[data-apk]');if(b){const id=b.dataset.apk,i=APK.sel.indexOf(id),need=APK.mode==='q'?12:APK.d.k;if(i>=0)APK.sel.splice(i,1);else if(APK.sel.length<need)APK.sel.push(id);apkRender();return;}
 const md=e.target.closest('[data-apkmode]');if(md){APK.mode=md.dataset.apkmode;APK.sel=[];apkRender();return;}
 if(e.target.closest('[data-apkcopy]')){const p=APK.d.players.find(x=>x.member===APK.member);APK.sel=[...(p?.qual||[])];apkRender();return;}
 if(e.target.closest('#apk-save')){const p=APK.d.players.find(x=>x.member===APK.member);const q=APK.mode==='q',mode=APK.mode;if(!p||!confirm('Enregistrer '+(q?'ces 12':'ce top 5')+' pour '+p.nick+' ?'))return;
  try{await call('POST','adminpick',{league:APK.d.league,member:APK.member,...(q?{qual:APK.sel}:{second:APK.sel})});say((q?'Les 12':'Le top 5')+' de '+p.nick+' enregistré'+(q?'es':'')+'.');await apkLoad();APK.member=p.member;APK.mode=mode;apkRender();}catch(err){say(err.message,true);}}});
