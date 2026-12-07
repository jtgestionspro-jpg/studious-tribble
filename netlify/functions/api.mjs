// Fonction Netlify : sert toute l'API /api/* avec le stockage Netlify Blobs (cohérence forte).
import {getStore} from '@netlify/blobs';
import {createAPI} from '../../src/api.mjs';
import {kvStore,blobsKV} from '../../src/kv.mjs';
const api=createAPI(undefined,()=>kvStore(blobsKV(getStore({name:'club-des-couronnes',consistency:'strong'}))));
export default async req=>api(req,{OWNER_KEY:globalThis.Netlify?.env.get('OWNER_KEY'),OWNER_EMAILS:globalThis.Netlify?.env.get('OWNER_EMAILS'),CUSTOM_EVENTS:globalThis.Netlify?.env.get('CUSTOM_EVENTS')});
export const config={path:'/api/*'};
