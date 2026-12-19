// Set Telegram webhook to the deployed Worker. Reads BOT_TOKEN/WEBHOOK_SECRET
// from .dev.vars (same token, never printed). Usage:
//   WORKER_URL=https://lilo-proxy-bot.<subdomain>.workers.dev node scripts/set-webhook.mjs
// DROP_PENDING=1 only if queued local-polling updates should be discarded.
import { readFileSync } from 'node:fs';
const vars={};
try{for(const line of readFileSync(new URL('../.dev.vars',import.meta.url),'utf8').split('\n')){
  const m=line.match(/^([A-Z_]+)=(.*)$/);if(m)vars[m[1]]=m[2].trim();}}catch{}
const token=process.env.BOT_TOKEN||vars.BOT_TOKEN;
const secret=process.env.WEBHOOK_SECRET||vars.WEBHOOK_SECRET;
const base=process.env.WORKER_URL||process.argv[2];
if(!token||!secret||!base){console.error('Need BOT_TOKEN/WEBHOOK_SECRET (.dev.vars) and WORKER_URL.');process.exit(1);}
const url=`${base.replace(/\/$/,'')}/webhook`;
const r=await fetch(`https://api.telegram.org/bot${token}/setWebhook`,{method:'POST',
 headers:{'content-type':'application/json'},
 body:JSON.stringify({url,secret_token:secret,
  allowed_updates:['message','callback_query','inline_query'],
  drop_pending_updates:process.env.DROP_PENDING==='1',max_connections:40})});
const j=await r.json().catch(()=>null);
console.log(JSON.stringify({ok:j?.ok,description:j?.description,url}));
if(!j?.ok)process.exit(1);
