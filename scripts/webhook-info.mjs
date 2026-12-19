import { readFileSync } from 'node:fs';
const vars={};
try{for(const line of readFileSync(new URL('../.dev.vars',import.meta.url),'utf8').split('\n')){
  const m=line.match(/^([A-Z_]+)=(.*)$/);if(m)vars[m[1]]=m[2].trim();}}catch{}
const token=process.env.BOT_TOKEN||vars.BOT_TOKEN;
if(!token){console.error('Need BOT_TOKEN (.dev.vars).');process.exit(1);}
const r=await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
const j=await r.json().catch(()=>null);
const i=j?.result??{};
console.log(JSON.stringify({ok:j?.ok,url:i.url,pending_update_count:i.pending_update_count,
 last_error_date:i.last_error_date,last_error_message:i.last_error_message,
 allowed_updates:i.allowed_updates},null,1));
