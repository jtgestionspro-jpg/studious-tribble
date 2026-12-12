// Branchement PostgreSQL (Supabase) : on présente la base comme D1 (prepare/bind/first/all/run/batch)
// pour réutiliser sqlStore() tel quel. Les requêtes SQLite sont traduites au vol.
import postgres from 'postgres';

/** Schéma PostgreSQL : mêmes tables que les migrations D1, dates en millisecondes (bigint). */
export const PG_SCHEMA=`
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL, emailkey TEXT NOT NULL UNIQUE, first TEXT NOT NULL, last TEXT NOT NULL, pwhash TEXT NOT NULL, salt TEXT NOT NULL, optin INTEGER NOT NULL DEFAULT 0, terms_at BIGINT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (tokenhash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account);
CREATE TABLE IF NOT EXISTS leagues (id TEXT PRIMARY KEY, invite TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created BIGINT NOT NULL, close12 BIGINT NOT NULL DEFAULT 0, close5 BIGINT NOT NULL DEFAULT 0, official12 TEXT, official5 TEXT, bareme TEXT);
CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, league TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE, account TEXT REFERENCES accounts(id) ON DELETE CASCADE, tokenhash TEXT NOT NULL UNIQUE, nick TEXT NOT NULL, nickkey TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','player')), created BIGINT NOT NULL, UNIQUE(league,nickkey));
CREATE UNIQUE INDEX IF NOT EXISTS members_league_account ON members(league,account);
CREATE INDEX IF NOT EXISTS members_account ON members(account);
CREATE TABLE IF NOT EXISTS league_events (id TEXT PRIMARY KEY, league TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE, ref TEXT, def TEXT, bareme TEXT NOT NULL DEFAULT 'potes', lock_at BIGINT NOT NULL, phase TEXT NOT NULL DEFAULT 'open', results TEXT NOT NULL DEFAULT '{}', rev INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS league_events_league ON league_events(league,pos);
CREATE TABLE IF NOT EXISTS entries (member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, event TEXT NOT NULL REFERENCES league_events(id) ON DELETE CASCADE, data TEXT NOT NULL, updated BIGINT NOT NULL, PRIMARY KEY(member,event));
CREATE INDEX IF NOT EXISTS entries_event ON entries(event);
CREATE TABLE IF NOT EXISTS votes (member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, event TEXT NOT NULL REFERENCES league_events(id) ON DELETE CASCADE, data TEXT NOT NULL, PRIMARY KEY(member,event));
CREATE INDEX IF NOT EXISTS votes_event ON votes(event);
CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, league TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, body TEXT NOT NULL, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS posts_league_time ON posts(league,created DESC);
CREATE INDEX IF NOT EXISTS posts_member_time ON posts(member,created DESC);
INSERT INTO leagues(id,invite,name,created) VALUES('__global__','CATALOGUE','Catalogue',0) ON CONFLICT DO NOTHING;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS nick TEXT;
ALTER TABLE leagues ADD COLUMN IF NOT EXISTS open INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
ALTER TABLE meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE leagues ENABLE ROW LEVEL SECURITY; ALTER TABLE members ENABLE ROW LEVEL SECURITY; ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY; ALTER TABLE league_events ENABLE ROW LEVEL SECURITY; ALTER TABLE entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE votes ENABLE ROW LEVEL SECURITY; ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
`;

/** Requête SQLite → PostgreSQL. */
export function toPg(q){
 let s=q;
 const ignore=/INSERT OR IGNORE INTO/.test(s);
 s=s.replace(/INSERT OR IGNORE INTO/g,'INSERT INTO').replace(/ORDER BY created,rowid/g,'ORDER BY created,id').replace(/LIMIT -1 OFFSET/g,'LIMIT ALL OFFSET');
 let i=0;s=s.replace(/\?/g,()=>'$'+(++i));
 if(ignore)s+=' ON CONFLICT DO NOTHING';
 return s;
}
// Les paramètres sans type (ex. INSERT … SELECT $1) sont typés d'après la valeur JS.
const typed=(s,v)=>s.replace(/\$(\d+)/g,(m,n)=>{const x=v[n-1];return typeof x==='number'?m+'::bigint':typeof x==='string'||x==null?m+'::text':m;});

/** Client PostgreSQL vu comme D1. url : chaîne de connexion (pooler Supabase, mode transaction). */
export function pgDB(url,opts={}){
 const sql=typeof url==='string'?postgres(url,{prepare:false,ssl:/supabase\.(co|com)/.test(url)?'require':undefined,max:opts.max??3,idle_timeout:20,connect_timeout:10,types:{bigint:{to:20,from:[20],serialize:x=>String(x),parse:x=>Number(x)}},onnotice:()=>{}}):url;
 const stmt=(q,v=[])=>({q:typed(toPg(q),v),v:v.map(x=>x===undefined?null:typeof x==='number'&&!Number.isInteger(x)?Math.floor(x):x),
  bind(...w){return stmt(q,w);},
  async first(){return (await sql.unsafe(this.q,this.v))[0]??null;},
  async all(){return {results:[...await sql.unsafe(this.q,this.v)]};},
  async run(){const r=await sql.unsafe(this.q,this.v);return {meta:{changes:r.count}};}
 });
 let ready=null;
 return {
  sql,
  /** Crée les tables au premier appel (idempotent). */
  ready(){return ready??=sql.unsafe(PG_SCHEMA).then(()=>true).catch(e=>{ready=null;throw e;});},
  prepare:q=>stmt(q),
  async batch(list){return sql.begin(async tx=>{const out=[];for(const s of list)out.push(await tx.unsafe(s.q,s.v));return out;});},
  end:()=>sql.end({timeout:2})
 };
}
