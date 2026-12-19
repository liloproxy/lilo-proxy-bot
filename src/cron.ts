import type { Env } from './types';
import { refreshDueSources, healthCheckBatch, expireStale, proxyStats } from './proxystore';
import { configHealthBatch, expireConfigs, configStats } from './configstore';
import { cooldownSec } from './cooldown';
import { Telegram } from './telegram';
import { nowSec, parseIds, esc, isFreeProfile } from './utils';
import { freshPool } from './pool';
import { geoEnrich, processAlerts, discoverSources, snapshotUptime,
 maybePostBestOfDay, notifyReferralRewards } from './phases';

// Every 5 minutes: conditional (ETag/Last-Modified) checks of due sources,
// fetch only changed feeds, dedupe, health-check batches, cooldown
// notifications, owner alerts on source failure / low pool.
export async function runCron(env:Env):Promise<void>{
 const lockNow=nowSec();
 const lock=await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES('cron_lock_until',?)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value
  WHERE CAST(app_settings.value AS INTEGER)<=?`)
  .bind(String(lockNow+420),lockNow).run().catch(()=>null);
 if(lock&&!lock.meta.changes){console.log('cron skipped: previous run still active');return;}
 try{await runCronInner(env);}finally{
  await env.DB.prepare("UPDATE app_settings SET value='0' WHERE key='cron_lock_until'").run().catch(()=>undefined);}}
async function runCronInner(env:Env):Promise<void>{
 // GitHub-pool mode: Actions does fetch/dedupe/GeoIP/health; Worker cron
 // only notifies/alerts/retention. Stale pool -> fall through to D1 pipeline.
 const pool=await freshPool(env);
 if(pool)console.log(`cron pool mode: generated ${pool.generatedAt}, `+
  `${pool.stats.proxiesDeliverable} proxies, ${pool.stats.configsHealthy} configs ready`);
 const results=pool?[]:await refreshDueSources(env,false);
 const changed=results.filter(r=>!r.unchanged&&!r.error).length;
 const unchanged=results.filter(r=>r.unchanged).length;
 const errors=results.filter(r=>r.error);
 console.log(`cron refresh: ${results.length} checked, ${changed} changed, ${unchanged} unchanged(304), ${errors.length} errors`);
 if(!pool){await healthCheckBatch(env,isFreeProfile(env)?12:60).catch(e=>console.error('proxy health batch',e));
 await configHealthBatch(env,isFreeProfile(env)?12:60).catch(e=>console.error('config health batch',e));}
 // refreshDueSources already expired stale rows; do not repeat the scans.
 // GeoIP/alerts hourly on the free profile: D1 free tier caps daily row
 // reads, and these batches were a major drain every 5 minutes.
 const minute=new Date(nowSec()*1000).getUTCMinutes();
 if(!pool&&(!isFreeProfile(env)||minute<5))
  await geoEnrich(env,isFreeProfile(env)?20:100).catch(()=>0);
 const tgEarly=new Telegram(env);
 if(!isFreeProfile(env)||(minute>=5&&minute<10))
  await processAlerts(env,tgEarly).catch(()=>0);
 await notifyReferralRewards(env,tgEarly).catch(()=>0);
 const tg=new Telegram(env);const now=nowSec();
 // Cooldown-ended notifications (opt-in)
 try{
  const cd=await cooldownSec(env);
  const due=await env.DB.prepare(`SELECT c.telegram_id FROM user_cooldown c
   JOIN notify_optin n ON n.telegram_id=c.telegram_id AND n.kind='cooldown'
   JOIN users u ON u.telegram_id=c.telegram_id AND u.banned=0
   WHERE c.notified=0 AND c.last_delivery_at IS NOT NULL AND c.last_delivery_at+MAX(300,?-COALESCE(u.cooldown_bonus_min,0)*60)<=?
   LIMIT ${isFreeProfile(env)?20:50}`).bind(cd,now).all<{telegram_id:number}>();
  for(const u of due.results??[]){
   const sent=await tg.send(u.telegram_id,'🔔 زمان انتظارت تمام شد؛ الان می‌توانی پروکسی/کانفیگ رایگان بعدی را بگیری. /start')
    .then(()=>true).catch(()=>false);
   if(sent)await env.DB.prepare('UPDATE user_cooldown SET notified=1 WHERE telegram_id=?')
    .bind(u.telegram_id).run();}
 }catch(e){console.error('notify failed',e);}
 // Owner alerts: repeated source failures or low healthy pool (throttled by hour bucket)
 try{
  const owners=[...parseIds(env.OWNER_IDS)];
  const failing=await env.DB.prepare(
   'SELECT name,consecutive_failures FROM proxy_sources WHERE enabled=1 AND consecutive_failures>=5')
   .all<{name:string;consecutive_failures:number}>();
  const s=await proxyStats(env);const cs=await configStats(env);
  const cfgHealthy=cs.byType.reduce((a,b)=>a+b.healthy,0);
  const hourBucket=Math.floor(now/3600);
  const lastAlert=await env.DB.prepare("SELECT value FROM app_settings WHERE key='last_owner_alert_hour'")
   .first<{value:string}>().catch(()=>null);
  if(owners.length&&Number(lastAlert?.value??0)!==hourBucket&&
     ((failing.results??[]).length||s.deliverable<100||cfgHealthy<50)){
   const text=`⚠️ هشدار Lilo Proxy\nمنابع در حال خطا: ${(failing.results??[]).map(f=>esc(f.name)+'×'+f.consecutive_failures).join(', ')||'—'}\nپروکسی آماده تحویل: ${s.deliverable} از ${s.total} فعال | کانفیگ سالم تازه: ${cfgHealthy}`;
   let sentAny=false;
   for(const o of owners)sentAny=await tg.send(o,text).then(()=>true).catch(()=>sentAny);
   if(sentAny)await env.DB.prepare("INSERT INTO app_settings(key,value) VALUES('last_owner_alert_hour',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(String(hourBucket)).run();}
 }catch(e){console.error('owner alert failed',e);}
 if(new Date(now*1000).getUTCMinutes()<5){
  await snapshotUptime(env).catch(()=>undefined);
  if(!pool)await discoverSources(env).catch(()=>0);
  await maybePostBestOfDay(env,tg).catch(()=>false);}
 if(isFreeProfile(env)&&new Date(now*1000).getUTCMinutes()>=5)return; // retention hourly on free plan
 const retention:[string,number][]=[
  ['DELETE FROM rate_limits WHERE window_start<?',now-86400],
  ['DELETE FROM processed_updates WHERE processed_at<?',now-7*86400],
  ['DELETE FROM proxy_checks WHERE checked_at<?',now-30*86400],
  ['DELETE FROM config_checks WHERE checked_at<?',now-30*86400],
  ['DELETE FROM proxy_refresh_log WHERE created_at<?',now-30*86400],
  ['DELETE FROM proxy_deliveries WHERE created_at<?',now-90*86400],
  ['DELETE FROM config_deliveries WHERE created_at<?',now-90*86400],
  ['DELETE FROM proxy_reports WHERE created_at<?',now-90*86400],
  ['DELETE FROM config_reports WHERE created_at<?',now-90*86400],
  ['DELETE FROM audit_logs WHERE created_at<?',now-180*86400],
  ['DELETE FROM proxies WHERE active=0 AND expires_at<?',now-7*86400],
  ['DELETE FROM configs WHERE active=0 AND expires_at<?',now-7*86400],
 ];
 for(const [sql,cut] of retention)
  await env.DB.prepare(sql).bind(cut).run().catch(()=>undefined);
 // Deactivate rows whose only source is disabled (daily; full-pool scan).
 if(new Date(now*1000).getUTCHours()!==0)return;
 await env.DB.prepare(`UPDATE proxies SET active=0 WHERE active=1 AND source_ids LIKE '[%]'
  AND CAST(substr(source_ids,2,length(source_ids)-2) AS INTEGER) IN
  (SELECT id FROM proxy_sources WHERE enabled=0) AND instr(source_ids,',')=0`).run().catch(()=>undefined);
 await env.DB.prepare(`UPDATE configs SET active=0 WHERE active=1 AND source_ids LIKE '[%]'
  AND CAST(substr(source_ids,2,length(source_ids)-2) AS INTEGER) IN
  (SELECT id FROM proxy_sources WHERE enabled=0) AND instr(source_ids,',')=0`).run().catch(()=>undefined);
}
