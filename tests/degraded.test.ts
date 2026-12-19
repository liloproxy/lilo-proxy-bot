import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index';
import type { Env, TgUpdate } from '../src/types';

// Regression: D1 daily quota exhausted -> every DB call throws. /start and
// pool delivery must still reply and the webhook must ack 200 (a 500 made
// Telegram retry for hours and the bot looked dead).
const quotaDb={
 prepare(){throw new Error('D1_ERROR: daily row read limit exceeded');},
 batch(){throw new Error('D1_ERROR: daily row read limit exceeded');},
} as unknown as D1Database;

const now=Math.floor(Date.now()/1000);
const poolJson=JSON.stringify({version:1,generatedAt:now,
 stats:{generatedAt:now,sourcesTotal:55,sourcesOk:55,sourcesFailed:0,
  proxiesTotal:1,proxiesDeliverable:1,configsTotal:0,configsHealthy:0,
  byProtocol:{mtproto:1},byType:{},byHealth:{verified:1},fakeTls:0,geoKnown:1},
 proxies:[{id:42,protocol:'mtproto',host:'1.2.3.4',port:443,secret:'ee0011',
  secret_kind:'ee',country:'DE',country_name:'Germany',city:null,asn:null,
  anonymity:null,latency_ms:50,uptime_pct:null,health:'verified',score:90,
  source_ids:'["pool"]',first_seen_at:now,last_seen_at:now,last_checked_at:now,
  check_failures:0,report_count:0,expires_at:now+86400,active:1,
  health_method:'tcp-connect',last_health_at:now,consecutive_success:1,
  consecutive_failures:0,uptime_score:90}],
 configs:[]});

const sent:{chat_id:number;text:string}[]=[];
const realFetch=globalThis.fetch;
globalThis.fetch=(async(input:unknown,init?:{body?:string})=>{
 const url=String(input);
 if(url.includes('pool.json'))return new Response(poolJson,{status:200});
 if(url.includes('api.telegram.org')){
  const body=JSON.parse(init?.body??'{}');
  if(url.endsWith('/sendMessage'))sent.push(body);
  return Response.json({ok:true,result:{message_id:sent.length}});}
 return realFetch(input as never,init as never);
}) as typeof fetch;

const env={DB:quotaDb,BOT_TOKEN:'test-token',WEBHOOK_SECRET:'s3cret',
 OWNER_IDS:'111',BOT_USERNAME:'LiloProxyBot',COOLDOWN_SEC:'1800',
 POOL_MODE:'github',POOL_URL:'https://example.com/pool.json.gz'} as Env;

let seq=900000;
const post=(update:Partial<TgUpdate>)=>worker.fetch(new Request(
 'https://example.com/webhook',{method:'POST',
  headers:{'content-type':'application/json',
   'x-telegram-bot-api-secret-token':'s3cret'},
  body:JSON.stringify({update_id:++seq,...update})}),
 env,{} as ExecutionContext);
const msg=(fromId:number,text:string)=>({message:{message_id:1,
 from:{id:fromId,is_bot:false,first_name:'Test',language_code:'fa'},
 chat:{id:fromId,type:'private'},date:now,text}});

test('webhook /start replies 200 with D1 fully down (owner)',async()=>{
 sent.length=0;
 const res=await post(msg(111,'/start'));
 assert.equal(res.status,200);
 assert.equal(sent.length,1);
 assert.match(sent[0]!.text,/Lilo Proxy/);
 assert.match(sent[0]!.text,/نامحدود/); // owner role from OWNER_IDS, no DB
});

test('pool delivery + memory cooldown with D1 fully down (normal user)',async()=>{
 sent.length=0;
 const res=await post(msg(222,'/mtproto'));
 assert.equal(res.status,200);
 assert.equal(sent.length,1);
 assert.match(sent[0]!.text,/MTPROTO/);
 // second delivery inside the window is blocked by in-memory cooldown
 const res2=await post(msg(222,'/mtproto'));
 assert.equal(res2.status,200);
 assert.equal(sent.length,2);
 assert.match(sent[1]!.text,/زمان|دقیقه/);
});

test('duplicate update acked without double reply when D1 down',async()=>{
 sent.length=0;
 const update={update_id:++seq,...msg(111,'/start')};
 const mk=()=>worker.fetch(new Request('https://example.com/webhook',
  {method:'POST',headers:{'content-type':'application/json',
   'x-telegram-bot-api-secret-token':'s3cret'},body:JSON.stringify(update)}),
  env,{} as ExecutionContext);
 assert.equal((await mk()).status,200);
 assert.equal((await mk()).status,200);
 assert.equal(sent.length,1);
});

test('device callback still replies with D1 fully down',async()=>{
 sent.length=0;
 const res=await post({callback_query:{id:'cb1',
  from:{id:111,is_bot:false,first_name:'Test',language_code:'fa'},
  message:{message_id:9,chat:{id:111,type:'private'},date:now},
  data:'device:android'}});
 assert.equal(res.status,200);
 assert.equal(sent.length,1);
 assert.match(sent[0]!.text,/دستگاهت ثبت شد/);
});
