export interface Env { DB: D1Database; BOT_TOKEN: string; WEBHOOK_SECRET: string; OWNER_IDS?: string; ADMIN_IDS?: string; BOT_USERNAME?: string; COOLDOWN_SEC?: string; TELEGRAM_API_BASE?: string; FETCH_RELAY_URL?: string; FETCH_RELAY_SECRET?: string; RUNTIME_PROFILE?: string; PUBLIC_URL?: string; POOL_MODE?: string; POOL_URL?: string; POOL_MAX_AGE_SEC?: string; }
export type Role = 'user'|'admin'|'owner';
export interface UserRow { telegram_id:number; username:string|null; first_name:string|null; last_name:string|null; language_code:string|null; role:Role; credits:number; unlimited:number; vip_until:number|null; banned:number; referred_by:number|null; state:string|null; state_data:string|null; created_at:number; updated_at:number; last_seen_at:number; operator?:string|null; device?:string|null; referral_code?:string|null; cooldown_bonus_min?:number; degraded?:number; }
export interface TgUser { id:number; is_bot?:boolean; first_name?:string; last_name?:string; username?:string; language_code?:string; }
export interface TgChat { id:number; type:string; }
export interface TgMessage { message_id:number; from?:TgUser; chat:TgChat; text?:string; date:number; }
export interface TgCallback { id:string; from:TgUser; message?:TgMessage; data?:string; }
export interface TgInlineQuery { id:string; from:TgUser; query:string; }
export interface TgUpdate { update_id:number; message?:TgMessage; edited_message?:TgMessage; callback_query?:TgCallback; inline_query?:TgInlineQuery; }
export interface InlineButton { text:string; callback_data?:string; url?:string; copy_text?:{text:string}; web_app?:{url:string}; }
