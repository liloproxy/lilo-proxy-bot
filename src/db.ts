import type { Env, TgUser, UserRow } from './types';
import { nowSec, parseIds } from './utils';
export async function audit(env:Env,actorId:number|null,action:string,targetType?:string,targetId?:string,details?:unknown){
 const safe=details===undefined?null:JSON.stringify(details).slice(0,1000);
 await env.DB.prepare('INSERT INTO audit_logs(actor_id,action,target_type,target_id,details,created_at) VALUES(?,?,?,?,?,?)')
  .bind(actorId,action.slice(0,80),targetType?.slice(0,80)??null,targetId?.slice(0,120)??null,safe,nowSec()).run().catch(()=>undefined);}
export async function getUser(env:Env,id:number):Promise<UserRow|null>{
 return env.DB.prepare('SELECT * FROM users WHERE telegram_id=?').bind(id).first<UserRow>();}
// When D1 is unavailable (e.g. free-tier daily quota exhausted), the bot must
// still answer: synthesize the user from the Telegram update + configured
// owner/admin IDs and skip persistence. Delivery then comes from the GitHub
// pool; only DB-backed features (favorites/history/ban list) pause.
export function syntheticUser(env:Env,tg:TgUser):UserRow{
 const owners=parseIds(env.OWNER_IDS),admins=parseIds(env.ADMIN_IDS);const now=nowSec();
 return{telegram_id:tg.id,username:tg.username??null,first_name:tg.first_name??null,
  last_name:tg.last_name??null,language_code:tg.language_code??null,
  role:owners.has(tg.id)?'owner':admins.has(tg.id)?'admin':'user',
  credits:0,unlimited:0,vip_until:null,banned:0,referred_by:null,state:null,
  state_data:null,created_at:now,updated_at:now,last_seen_at:now,
  operator:null,device:null,referral_code:null,cooldown_bonus_min:0,degraded:1};}
export async function ensureUser(env:Env,tg:TgUser):Promise<{user:UserRow;created:boolean}>{
 try{return await ensureUserDb(env,tg);}
 catch(e){console.error('ensureUser degraded (D1 unavailable)',
  e instanceof Error?e.message:String(e));
  return{user:syntheticUser(env,tg),created:false};}}
async function ensureUserDb(env:Env,tg:TgUser):Promise<{user:UserRow;created:boolean}>{
 const existing=await getUser(env,tg.id);const now=nowSec();
 const owners=parseIds(env.OWNER_IDS),admins=parseIds(env.ADMIN_IDS);
 const configured=owners.size>0||admins.size>0;
 // Role is derived from deployment config when configured, so removing an ID
 // from OWNER_IDS/ADMIN_IDS actually revokes access on next interaction.
 const role=owners.has(tg.id)?'owner':admins.has(tg.id)?'admin'
  :configured?'user':(existing?.role??'user');
 const clean=(v:string|undefined,max:number)=>v?v.slice(0,max):null;
 if(existing){
  await env.DB.prepare(`UPDATE users SET username=?,first_name=?,last_name=?,language_code=?,
   role=?,last_seen_at=?,updated_at=? WHERE telegram_id=?`)
   .bind(clean(tg.username,64),clean(tg.first_name,64),clean(tg.last_name,64),
    clean(tg.language_code,16),role,now,now,tg.id).run();
  return{user:{...existing,username:tg.username??null,first_name:tg.first_name??null,
   last_name:tg.last_name??null,language_code:tg.language_code??null,role},created:false};}
 await env.DB.prepare(`INSERT OR IGNORE INTO users(telegram_id,username,first_name,last_name,language_code,role,credits,unlimited,created_at,updated_at,last_seen_at)
  VALUES(?,?,?,?,?,?,0,0,?,?,?)`).bind(tg.id,clean(tg.username,64),clean(tg.first_name,64),
  clean(tg.last_name,64),clean(tg.language_code,16),role,now,now,now).run();
 const user=await getUser(env,tg.id);if(!user)throw new Error('user create failed');
 return{user,created:true};}
const memRate=new Map<string,{windowStart:number;count:number}>();
export async function rateLimit(env:Env,userId:number,action:string,limit:number,windowSec=60):Promise<boolean>{
 const now=nowSec();const windowStart=Math.floor(now/windowSec)*windowSec;
 try{
  const row=await env.DB.prepare(`INSERT INTO rate_limits(telegram_id,action,window_start,count)
   VALUES(?,?,?,1) ON CONFLICT(telegram_id,action,window_start)
   DO UPDATE SET count=count+1 RETURNING count`)
   .bind(userId,action,windowStart).first<{count:number}>();
  return (row?.count??1)<=limit;
 }catch{ // D1 down: in-memory fallback so abuse limits still roughly apply
  const key=userId+':'+action;const cur=memRate.get(key);
  if(!cur||cur.windowStart!==windowStart){memRate.set(key,{windowStart,count:1});return true;}
  cur.count++;return cur.count<=limit;}}
export async function deleteMyData(env:Env,userId:number):Promise<void>{
 const stmts=[
  'DELETE FROM proxy_deliveries WHERE telegram_id=?',
  'DELETE FROM config_deliveries WHERE telegram_id=?',
  'DELETE FROM proxy_favorites WHERE telegram_id=?',
  'DELETE FROM config_favorites WHERE telegram_id=?',
  'DELETE FROM proxy_reports WHERE telegram_id=?',
  'DELETE FROM config_reports WHERE telegram_id=?',
  'DELETE FROM notify_optin WHERE telegram_id=?',
  'DELETE FROM alert_subs WHERE telegram_id=?',
  'DELETE FROM delivery_feedback WHERE telegram_id=?',
  'DELETE FROM sub_tokens WHERE telegram_id=?',
  // user_cooldown retained as tombstone so deletion cannot reset cooldown
  'DELETE FROM rate_limits WHERE telegram_id=?',
  'UPDATE audit_logs SET actor_id=NULL WHERE actor_id=?',
 ].map(sql=>env.DB.prepare(sql).bind(userId));
 // Keep only an anonymized row so a ban cannot be evaded by deleting data.
 stmts.push(env.DB.prepare(`UPDATE users SET username=NULL,first_name=NULL,last_name=NULL,
  language_code=NULL,state=NULL,state_data=NULL,operator=NULL,device=NULL,referral_code=NULL,updated_at=? WHERE telegram_id=?`)
  .bind(nowSec(),userId));
 await env.DB.batch(stmts);}
// D1 free tier caps rows READ per day (5M) as well as written. Aggregate
// stats scan the whole pool, so cache them in app_settings (1 row) and
// recompute at most once per TTL instead of on every cron/start/status hit.
export async function cachedJson<T>(env:Env,key:string,ttlSec:number,
 compute:()=>Promise<T>):Promise<T>{
 const now=nowSec();
 try{
  const row=await env.DB.prepare('SELECT value FROM app_settings WHERE key=?')
   .bind(key).first<{value:string}>();
  if(row?.value){
   const parsed=JSON.parse(row.value) as {at:number;data:T};
   if(parsed&&typeof parsed.at==='number'&&now-parsed.at<ttlSec)return parsed.data;}
 }catch{/* cache miss/unavailable: compute below */}
 const data=await compute();
 await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES(?,?)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value`)
  .bind(key,JSON.stringify({at:now,data})).run().catch(()=>undefined);
 return data;}
export const isAdmin=(u:UserRow)=>u.role==='admin'||u.role==='owner';
export const isOwner=(u:UserRow)=>u.role==='owner';
