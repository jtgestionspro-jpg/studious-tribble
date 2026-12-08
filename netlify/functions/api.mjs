// Fonction Netlify : sert toute l'API (/api/*).
// Avec la variable DATABASE_URL (Supabase), les données vont dans PostgreSQL ; sinon dans Netlify Blobs.
// Au premier démarrage sur une base vide, les données déjà dans Netlify Blobs y sont recopiées.
import {getStore} from '@netlify/blobs';
import {createAPI,sqlStore} from '../../src/api.mjs';
import {kvStore,blobsKV} from '../../src/kv.mjs';
import {pgDB} from '../../src/pg.mjs';
import {kvToSql} from '../../src/migrate.mjs';

const env=k=>globalThis.Netlify?.env.get(k);
const blobs=()=>blobsKV(getStore({name:'club-des-couronnes',consistency:'strong'}));
let pg=null,boot=null;
async function start(){
 const url=env('DATABASE_URL');if(!url)return null;
 const db=pgDB(url,{max:2});await db.ready();
 const [{n}]=await db.sql.unsafe('SELECT COUNT(*)::int AS n FROM accounts');
 if(n===0){try{console.log('Reprise Netlify Blobs → Supabase',await kvToSql(blobs(),db));}catch(e){console.error('Reprise impossible',e);}}
 return db;
}
const api=createAPI(undefined,e=>e.PG?sqlStore(e.PG):kvStore(blobs()));
export default async req=>{
 if(!pg){boot??=start().catch(e=>{boot=null;throw e;});try{pg=await boot;}catch(e){console.error('Base Supabase injoignable',e);return Response.json({error:'La base de données ne répond pas. Réessaie dans un instant.'},{status:503});}}
 return api(req,{PG:pg,OWNER_KEY:env('OWNER_KEY'),OWNER_EMAILS:env('OWNER_EMAILS'),CUSTOM_EVENTS:env('CUSTOM_EVENTS')});
};
export const config={path:'/api/*'};
