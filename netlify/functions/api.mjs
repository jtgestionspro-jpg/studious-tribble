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
 // Les ligues de l'ancienne Règle 3 (Escalier) sont supprimées, avec leurs membres, pronos et messages (suppression en cascade).
 try{const d=await db.sql.unsafe("DELETE FROM leagues WHERE bareme='escalier' AND left(id,2)<>'__' RETURNING id,name");if(d.length)console.log('Ligues Règle 3 supprimées',d.map(x=>x.name));const r=await db.sql.unsafe("DELETE FROM leagues WHERE name='Ligue test robot' AND id IN ('1ffec5c4-25e1-4e65-b08e-4e03f760cf27','4859a6a8-b989-46c3-b284-7b9478d82b8c') RETURNING id");if(r.length)console.log('Ligues de test supprimées',r.length);const x=await db.sql.unsafe("UPDATE leagues SET bareme='potes' WHERE bareme='express' AND left(id,2)<>'__' RETURNING id");if(x.length)console.log('Ligues Express passées en Règle 1',x.length);}catch(e){console.error('Nettoyage Règle 3',e);}
 if(n===0){try{console.log('Reprise Netlify Blobs → Supabase',await kvToSql(blobs(),db));}catch(e){console.error('Reprise impossible',e);}}
 return db;
}
const api=createAPI(undefined,e=>e.PG?sqlStore(e.PG):kvStore(blobs()));
export default async req=>{
 if(!pg){boot??=start().catch(e=>{boot=null;throw e;});try{pg=await boot;}catch(e){console.error('Base Supabase injoignable',e);return Response.json({error:'La base de données ne répond pas. Réessaie dans un instant.'},{status:503});}}
 return api(req,{PG:pg,OWNER_KEY:env('OWNER_KEY'),OWNER_EMAILS:env('OWNER_EMAILS'),CUSTOM_EVENTS:env('CUSTOM_EVENTS'),BREVO_API_KEY:env('BREVO_API_KEY'),MAIL_FROM:env('MAIL_FROM')});
};
export const config={path:'/api/*'};
