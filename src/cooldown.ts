import type { Env, UserRow } from './types';
import { nowSec, randomId } from './utils';
import { cooldownDecision, faRemaining, COOLDOWN_SEC } from './configs';

export function effectiveCooldownSec(base:number,bonusMin=0):number{
 return base<=300?base:Math.max(300,base-Math.max(0,bonusMin)*60);}
export async function cooldownSec(env:Env,user?:UserRow):Promise<number>{
 try{const r=await env.DB.prepare("SELECT value FROM app_settings WHERE key='cooldown_sec'").first<{value:string}>();
  if(r){const n=Number(r.value);if(Number.isFinite(n))return effectiveCooldownSec(Math.min(86400,Math.max(0,n)),user?.cooldown_bonus_min??0);}}catch{/* pre-migration */}
 const n=Number(env.COOLDOWN_SEC??COOLDOWN_SEC);
 return effectiveCooldownSec(Number.isFinite(n)&&n>=0?Math.min(86400,n):COOLDOWN_SEC,user?.cooldown_bonus_min??0);}
export const isUnlimitedUser=(u:UserRow)=>u.role==='owner'||u.role==='admin';
export interface CooldownClaim{allowed:boolean;remainingSec:number;replacement:boolean;error?:string;token?:string;}
function blockedError(remainingSec:number,total:number){
 return `⏳ همه‌چیز رایگان است؛ برای جلوگیری از سوءاستفاده هر ${Math.max(1,Math.round(total/60))} دقیقه یک پروکسی/کانفیگ می‌گیری. ${faRemaining(remainingSec)} دیگر دوباره امتحان کن.`;}
export async function checkCooldown(env:Env,user:UserRow):Promise<CooldownClaim>{
 if(!isUnlimitedUser(user)&&await maintenanceOn(env))
  return{allowed:false,remainingSec:0,replacement:false,error:MAINTENANCE_MSG};
 const row=await env.DB.prepare('SELECT last_delivery_at,replacement_until,claim_until FROM user_cooldown WHERE telegram_id=?')
  .bind(user.telegram_id).first<{last_delivery_at:number|null;replacement_until:number|null;claim_until:number|null}>();
 const total=await cooldownSec(env,user);const now=nowSec();
 const d=cooldownDecision({lastDeliveryAt:row?.last_delivery_at??null,
  replacementUntil:row?.replacement_until??null},isUnlimitedUser(user),now,total);
 if(d.allowed&&row?.claim_until&&row.claim_until>now&&!isUnlimitedUser(user))
  return{allowed:false,remainingSec:row.claim_until-now,replacement:false,
   error:'⏳ یک درخواست تحویل دیگر در حال پردازش است؛ چند ثانیه دیگر دوباره امتحان کن.'};
 return{...d,error:d.allowed?undefined:blockedError(d.remainingSec,total)};}
// Atomically reserve the single delivery slot. This closes the race where two
// parallel commands/callbacks both passed checkCooldown before either consumed.
export async function maintenanceOn(env:Env):Promise<boolean>{
 try{const r=await env.DB.prepare("SELECT value FROM app_settings WHERE key='maintenance'").first<{value:string}>();
  return r?.value==='1';}catch{return false;}}
export const MAINTENANCE_MSG='🛠 ربات موقتاً در حال تعمیرات/به‌روزرسانی است؛ کمی بعد دوباره امتحان کن. زمان انتظارت مصرف نمی‌شود.';
export async function claimCooldown(env:Env,user:UserRow):Promise<CooldownClaim>{
 if(isUnlimitedUser(user))return{allowed:true,remainingSec:0,replacement:false};
 if(await maintenanceOn(env))return{allowed:false,remainingSec:0,replacement:false,error:MAINTENANCE_MSG};
 const now=nowSec();const total=await cooldownSec(env,user);const token=randomId('claim');
 await env.DB.prepare('INSERT OR IGNORE INTO user_cooldown(telegram_id) VALUES(?)')
  .bind(user.telegram_id).run();
 const r=await env.DB.prepare(`UPDATE user_cooldown SET claim_token=?,claim_until=?
  WHERE telegram_id=? AND (claim_until IS NULL OR claim_until<=?)
  AND (replacement_until>=? OR last_delivery_at IS NULL OR last_delivery_at+?<=?)`)
  .bind(token,now+180,user.telegram_id,now,now,total,now).run();
 if(r.meta.changes){
  const row=await env.DB.prepare('SELECT replacement_until FROM user_cooldown WHERE telegram_id=?')
   .bind(user.telegram_id).first<{replacement_until:number|null}>();
  return{allowed:true,remainingSec:0,replacement:!!row?.replacement_until&&row.replacement_until>=now,token};}
 return checkCooldown(env,user);}
export async function releaseCooldown(env:Env,user:UserRow,token?:string){
 if(!token||isUnlimitedUser(user))return;
 await env.DB.prepare('UPDATE user_cooldown SET claim_token=NULL,claim_until=NULL WHERE telegram_id=? AND claim_token=?')
  .bind(user.telegram_id,token).run().catch(()=>undefined);}
export async function consumeCooldown(env:Env,user:UserRow,kind:string,refId:number,replacement=false,token?:string){
 if(isUnlimitedUser(user))return;
 const now=nowSec();
 if(token){
  await env.DB.prepare(`UPDATE user_cooldown SET
   last_delivery_at=CASE WHEN ? THEN last_delivery_at ELSE ? END,
   last_kind=?,last_ref_id=?,replacement_until=NULL,notified=0,
   claim_token=NULL,claim_until=NULL
   WHERE telegram_id=? AND claim_token=?`)
   .bind(replacement?1:0,now,kind,refId,user.telegram_id,token).run();await maybeRewardReferral(env,user.telegram_id);return;}
 await env.DB.prepare(`INSERT INTO user_cooldown(telegram_id,last_delivery_at,last_kind,last_ref_id,replacement_until)
  VALUES(?,?,?,?,NULL) ON CONFLICT(telegram_id) DO UPDATE SET
  last_delivery_at=CASE WHEN ? THEN last_delivery_at ELSE excluded.last_delivery_at END,
  last_kind=excluded.last_kind,last_ref_id=excluded.last_ref_id,replacement_until=NULL,notified=0,
  claim_token=NULL,claim_until=NULL`)
  .bind(user.telegram_id,now,kind,refId,replacement?1:0).run();await maybeRewardReferral(env,user.telegram_id);}
// Grant at most one replacement per delivered item, only for that item.
// Referral: reward inviter once invitee receives a first delivery.
// -10 min cooldown per rewarded invite, capped so effective floor stays 5 min.
export async function maybeRewardReferral(env:Env,inviteeId:number):Promise<void>{
 try{const r=await env.DB.prepare(`UPDATE referrals SET rewarded_at=?
   WHERE invitee_id=? AND rewarded_at IS NULL RETURNING inviter_id`)
   .bind(nowSec(),inviteeId).first<{inviter_id:number}>();
  if(r)await env.DB.prepare(`UPDATE users SET cooldown_bonus_min=MIN(25,cooldown_bonus_min+10)
   WHERE telegram_id=?`).bind(r.inviter_id).run();}catch{/* pre-migration */}}
export async function grantReplacementIfRecent(env:Env,userId:number,refKey?:string):Promise<boolean>{
 const now=nowSec();
 const row=await env.DB.prepare('SELECT last_delivery_at,replacement_for FROM user_cooldown WHERE telegram_id=?')
  .bind(userId).first<{last_delivery_at:number|null;replacement_for:string|null}>();
 if(!row?.last_delivery_at||now-row.last_delivery_at>300)return false;
 if(refKey&&row.replacement_for===refKey)return false;
 const r=await env.DB.prepare(`UPDATE user_cooldown SET replacement_until=?,replacement_for=?
  WHERE telegram_id=? AND (replacement_for IS NULL OR replacement_for<>?)`)
  .bind(now+1800,refKey??null,userId,refKey??'').run();
 return !!r.meta.changes;}

export async function refundCooldown(env:Env,user:UserRow,kind:string,refId:number){
 if(isUnlimitedUser(user))return;
 await env.DB.prepare(`UPDATE user_cooldown SET last_delivery_at=NULL,last_kind=NULL,last_ref_id=NULL
  WHERE telegram_id=? AND last_kind=? AND last_ref_id=?`)
  .bind(user.telegram_id,kind,refId).run().catch(()=>undefined);}
