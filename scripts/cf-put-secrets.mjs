// Upload Worker secrets from .dev.vars WITHOUT printing values.
// Same BOT_TOKEN as local bot (no rotation). Relay vars are intentionally
// NOT uploaded: Cloudflare uses direct fetch + cloudflare:sockets.
// Requires: wrangler authenticated (login or CLOUDFLARE_API_TOKEN env).
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const vars={};
for(const line of readFileSync(new URL('../.dev.vars',import.meta.url),'utf8').split('\n')){
  const m=line.match(/^([A-Z_]+)=(.*)$/);if(m)vars[m[1]]=m[2].trim();}
for(const key of ['BOT_TOKEN','WEBHOOK_SECRET','OWNER_IDS','ADMIN_IDS']){
  if(!vars[key]){console.log(key+': skipped (empty)');continue;}
  const r=spawnSync('npx',['wrangler','secret','put',key],
    {input:vars[key],encoding:'utf8',stdio:['pipe','pipe','pipe']});
  console.log(key+': '+(r.status===0?'uploaded':'FAILED'));
  if(r.status!==0){console.error((r.stderr||'').slice(-500));process.exit(1);}}
