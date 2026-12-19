import type { Env, TgUpdate } from './types';
import { Telegram } from './telegram';
import { ensureUser, rateLimit } from './db';
import { welcomeText, mainMenu, backMenu, langOf } from './menus';
import { cooldownSec } from './cooldown';
import { botCommand, botCallback } from './botux';
import type { Ctx } from './v2common';

export async function handleUpdate(env:Env,update:TgUpdate):Promise<void>{
 const tg=new Telegram(env);
 if(update.callback_query){
  const cq=update.callback_query;
  if(cq.from.is_bot)return;
  const{user}=await ensureUser(env,cq.from);
  if(user.banned&&cq.data!=='delete_my_data_confirm'){await tg.answerCallback(cq.id,'حساب شما مسدود است.');return;}
  if(!(await rateLimit(env,user.telegram_id,'callback',40,60))){
   await tg.answerCallback(cq.id,'⏳ کمی آهسته‌تر؛ یک دقیقه دیگر دوباره امتحان کن.');return;}
  await tg.answerCallback(cq.id);
  const chatId=cq.message?.chat.id??cq.from.id;
  const isPrivate=!cq.message||cq.message.chat.type==='private';
  const ctx:Ctx={env,tg,chatId,user,cmd:'',args:[],raw:'',rest:''};
  if(!isPrivate&&!/^(help|guide(:\w+)?|guide2:\w+:\w+|apps|device(:\w+)?|safety)$/.test(cq.data??'')){
   await tg.send(chatId,'🔒 برای امنیت، تحویل و مدیریت فقط در چت خصوصی ربات است: @'+(env.BOT_USERNAME??'LiloProxyBot'));return;}
  const ok=await botCallback(ctx,cq.data??'').catch(async e=>{
   console.error('callback failed',e instanceof Error?e.message:String(e));
   await tg.send(ctx.chatId,'❌ خطای داخلی؛ دوباره امتحان کن.',backMenu).catch(()=>undefined);return true;});
  if(!ok)await tg.send(ctx.chatId,'این دکمه دیگر فعال نیست؛ /start را بزن.',mainMenu(user));
  return;}
 if(update.inline_query){
  const iq=update.inline_query;if(iq.from.is_bot)return;
  const{user}=await ensureUser(env,iq.from);
  if(user.banned)return;
  if(!(await rateLimit(env,user.telegram_id,'inline',20,60)))return;
  // Inline results are visible to everyone in the chat and selection is not a
  // reliable delivery event, so never put a usable secret/config inline.
  // This also prevents cooldown bypass by repeated inline queries.
  await tg.call('answerInlineQuery',{inline_query_id:iq.id,results:[],cache_time:0,
   is_personal:true,switch_pm_text:'🔌 دریافت پروکسی/کانفیگ سالم رایگان',
   switch_pm_parameter:'inline'}).catch(()=>undefined);
  return;}
 const msg=update.message;
 if(!msg?.from||msg.from.is_bot||!msg.text)return;
 const{user,created}=await ensureUser(env,msg.from);
 if(user.banned&&!msg.text.trim().startsWith('/delete_my_data')){if(msg.chat.type==='private')await tg.send(msg.chat.id,'حساب شما مسدود است.');return;}
 if(!(await rateLimit(env,user.telegram_id,'message',30,60))){
  if(msg.chat.type==='private')await tg.send(msg.chat.id,'⏳ کمی آهسته‌تر؛ یک دقیقه دیگر دوباره امتحان کن.');return;}
 const text=msg.text.trim().slice(0,1000);
 if(!text.startsWith('/')){
  if(msg.chat.type==='private'){
   const cdMin=Math.max(1,Math.round(await cooldownSec(env)/60));
   await tg.send(msg.chat.id,created?welcomeText(user,cdMin)
    :'👋 از منوی زیر انتخاب کن؛ برای راهنما /help',mainMenu(user));}return;}
 const [rawCmd,...args]=text.split(/\s+/);
 const [cmdPart,addressedTo]=((rawCmd??'').split('@') as [string,string?]);
 const cmd=cmdPart.toLowerCase();
 // In groups, ignore commands addressed to other bots and never deliver secrets.
 if(msg.chat.type!=='private'){
  if(addressedTo&&env.BOT_USERNAME&&addressedTo.toLowerCase()!==env.BOT_USERNAME.toLowerCase())return;
  if(cmd==='/start'||cmd==='/help')
   await tg.send(msg.chat.id,'🔌 Lilo Proxy رایگان است؛ برای دریافت امن پروکسی/کانفیگ در چت خصوصی ربات پیام بده: @'+(env.BOT_USERNAME??'LiloProxyBot'));
  return;}
 const ctx:Ctx={env,tg,chatId:msg.chat.id,user,cmd,args:args.slice(0,10),raw:text,
  rest:text.slice(rawCmd!.length).trim().slice(0,1000)};
 const ok=await botCommand(ctx).catch(async e=>{
  console.error('command failed',cmd,e instanceof Error?e.message:String(e));
  await tg.send(msg.chat.id,'❌ خطای داخلی؛ دوباره امتحان کن.',backMenu).catch(()=>undefined);return true;});
 if(!ok)await tg.send(msg.chat.id,'دستور ناشناخته است. /help را ببین.',mainMenu(user));}
