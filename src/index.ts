import type { Env, TgUpdate } from './types';
import { handleUpdate } from './handlers';
import { runCron } from './cron';
import { nowSec, verifyWebhookSecret } from './utils';
import { statusPage, miniAppPage, miniAppApi, serveSubscription } from './webapp';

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
  const inserted=await env.DB.prepare('INSERT OR IGNORE INTO processed_updates(update_id,processed_at) VALUES(?,?)')
   .bind(update.update_id,nowSec()).run();
  if(!inserted.meta.changes)return Response.json({ok:true,duplicate:true});
  try{await handleUpdate(env,update);}
  catch(err){console.error('handleUpdate failed',err instanceof Error?err.message:String(err));
   await env.DB.prepare('DELETE FROM processed_updates WHERE update_id=?')
    .bind(update.update_id).run().catch(()=>undefined);
   return Response.json({ok:false},{status:500});}
  return Response.json({ok:true});
 },
 async scheduled(_event:ScheduledEvent,env:Env,ctx:ExecutionContext):Promise<void>{
  ctx.waitUntil(runCron(env).catch(err=>
   console.error('cron failed',err instanceof Error?err.message:String(err))));
 }
};
