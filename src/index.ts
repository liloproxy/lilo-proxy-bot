import type { Env, TgUpdate } from './types';
import { handleUpdate } from './handlers';
import { runCron } from './cron';
import { nowSec, verifyWebhookSecret } from './utils';
import { statusPage, miniAppPage, miniAppApi, serveSubscription } from './webapp';

// In-isolate dedupe fallback for when D1 is unavailable (free-tier daily
// quota): without it Telegram retries would re-deliver the same update.
const memSeen=new Map<number,number>();
function memDuplicate(updateId:number):boolean{
 const now=nowSec();
 if(memSeen.size>2000)for(const[k,at]of memSeen)if(now-at>3600)memSeen.delete(k);
 if(memSeen.has(updateId))return true;
 memSeen.set(updateId,now);return false;}

export default {
 async fetch(request:Request,env:Env,_ctx:ExecutionContext):Promise<Response>{
  const url=new URL(request.url);
  if(url.pathname==='/health'){
   try{await env.DB.prepare('SELECT 1').first();
    return Response.json({ok:true,service:'lilo-proxy-bot',db:true,time:nowSec()});
   }catch{return Response.json({ok:false,service:'lilo-proxy-bot',db:false,time:nowSec()},{status:503});}}
  if(url.pathname==='/status'&&request.method==='GET')return statusPage(env);
  if(url.pathname==='/app'&&request.method==='GET')return miniAppPage(env);
  if(url.pathname==='/api/app'&&request.method==='POST')return miniAppApi(env,request);
  const sub=url.pathname.match(/^\/sub\/([A-Za-z0-9_]+)(?:\/(clash|singbox))?$/);
  if(sub&&request.method==='GET')return serveSubscription(env,sub[1]!,sub[2]??'sub64');
  if(url.pathname==='/'&&request.method==='GET')
   return new Response('Lilo Proxy — free healthy proxies & VPN configs.',
    {headers:{'content-type':'text/plain; charset=utf-8','x-content-type-options':'nosniff'}});
  if(url.pathname!=='/webhook'||request.method!=='POST')
   return new Response('Not found',{status:404,headers:{'x-content-type-options':'nosniff'}});
  if(!verifyWebhookSecret(request.headers.get('x-telegram-bot-api-secret-token'),env.WEBHOOK_SECRET))
   return new Response('Unauthorized',{status:401});
  const len=Number(request.headers.get('content-length')??0);
  if(len>1_000_000)return new Response('Too large',{status:413});
  const raw=await request.text();
  if(raw.length>1_000_000)return new Response('Too large',{status:413});
  let update:TgUpdate;
  try{update=JSON.parse(raw) as TgUpdate;}catch{return new Response('Bad JSON',{status:400});}
  if(!update||typeof update!=='object'||!Number.isSafeInteger(update.update_id))
   return new Response('Bad update',{status:400});
  // Dedupe must never block the reply: if D1 is down (quota), fall back to
  // in-memory dedupe and still handle the update from the GitHub pool.
  let duplicate=memDuplicate(update.update_id);
  if(!duplicate){
   try{
    const inserted=await env.DB.prepare('INSERT OR IGNORE INTO processed_updates(update_id,processed_at) VALUES(?,?)')
     .bind(update.update_id,nowSec()).run();
    duplicate=!inserted.meta.changes;
   }catch(e){console.error('webhook dedupe degraded (D1 unavailable)',
     e instanceof Error?e.message:String(e));}}
  if(duplicate)return Response.json({ok:true,duplicate:true});
  // Always ack 200 once the secret checks out: a 500 makes Telegram retry
  // the same update for hours and the user sees a dead bot. Handler errors
  // are logged (no message text) and the handler itself sends fallbacks.
  try{await handleUpdate(env,update);}
  catch(err){console.error('handleUpdate failed',err instanceof Error?err.message:String(err));}
  return Response.json({ok:true});
 },
 async scheduled(_event:ScheduledEvent,env:Env,ctx:ExecutionContext):Promise<void>{
  ctx.waitUntil(runCron(env).catch(err=>
   console.error('cron failed',err instanceof Error?err.message:String(err))));
 }
};
