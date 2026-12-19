import type { Env, InlineButton } from './types';
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export class Telegram {
 constructor(private env:Env){}
 private relayHeaders():Record<string,string>{
  return this.env.FETCH_RELAY_SECRET?{'x-lilo-relay-secret':this.env.FETCH_RELAY_SECRET}:{};}
 async call<T=unknown>(method:string,body:Record<string,unknown>={}):Promise<T>{
  const base=this.env.TELEGRAM_API_BASE?.replace(/\/$/,'');
  let lastErr:unknown;
  for(let attempt=0;attempt<3;attempt++){
   try{
    const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);
    let r:Response;
    try{r=base
     ?await fetch(`${base}/telegram/${method}`,{method:'POST',signal:ctrl.signal,
       headers:{'content-type':'application/json',...this.relayHeaders()},body:JSON.stringify(body)})
     :await fetch(`https://api.telegram.org/bot${this.env.BOT_TOKEN}/${method}`,
       {method:'POST',signal:ctrl.signal,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    }finally{clearTimeout(timer);}
    const j=await r.json().catch(()=>null) as {ok:boolean;result:T;description?:string;
     parameters?:{retry_after?:number}}|null;
    if(j?.ok)return j.result;
    const desc=j?.description??('HTTP '+r.status);
    // Never retry permanent errors (blocked bot, chat not found, bad request).
    if(r.status===429||j?.parameters?.retry_after){
     const wait=Math.min(30,Math.max(1,j?.parameters?.retry_after??2));
     if(attempt<2){await sleep(wait*1000);continue;}}
    throw new Error(`Telegram ${method}: ${desc}`);
   }catch(e){lastErr=e;throw e;}}
  throw lastErr instanceof Error?lastErr:new Error('Telegram request failed');}
 send(chatId:number,text:string,buttons?:InlineButton[][]){
  const safeButtons=buttons?.map(row=>row.filter(b=>
   (!b.callback_data||new TextEncoder().encode(b.callback_data).length<=64)&&
   (!b.url||/^https:\/\//.test(b.url))&&(!b.copy_text||b.copy_text.text.length<=256))).filter(row=>row.length);
  return this.call('sendMessage',{chat_id:chatId,text:text.slice(0,4096),parse_mode:'HTML',
   disable_web_page_preview:true,...(safeButtons?.length?{reply_markup:{inline_keyboard:safeButtons}}:{})});}
 edit(chatId:number,messageId:number,text:string,buttons?:InlineButton[][]){
  return this.call('editMessageText',{chat_id:chatId,message_id:messageId,text:text.slice(0,4096),
   parse_mode:'HTML',disable_web_page_preview:true,
   ...(buttons?{reply_markup:{inline_keyboard:buttons}}:{})}).catch((e:unknown)=>{if(e instanceof Error&&/not modified/i.test(e.message))return undefined;throw e;});}
 sendPhoto(chatId:number,photo:string,caption?:string){
  if(!/^https:\/\//.test(photo))return Promise.reject(new Error('photo URL must be https'));
  return this.call('sendPhoto',{chat_id:chatId,photo,
   ...(caption?{caption:caption.slice(0,1024),parse_mode:'HTML'}:{})});}
 answerInline(id:string,results:unknown[]){return this.call('answerInlineQuery',
  {inline_query_id:id,results:results.slice(0,50),cache_time:0,is_personal:true}).catch(()=>undefined);}
 answerCallback(id:string,text?:string){return this.call('answerCallbackQuery',
  {callback_query_id:id,...(text?{text:text.slice(0,200),show_alert:false}:{})}).catch(()=>undefined);}
 async sendDocument(chatId:number,filename:string,content:string,caption:string){
  const safeName=filename.replace(/[^A-Za-z0-9._-]/g,'_').slice(0,80)||'lilo.txt';
  if(content.length>2_000_000)throw new Error('document too large');
  const base=this.env.TELEGRAM_API_BASE?.replace(/\/$/,'');
  if(base){
   const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),30000);
   try{
    const rr=await fetch(`${base}/telegram-document`,{method:'POST',signal:ctrl.signal,
     headers:{'content-type':'application/json',...this.relayHeaders()},
     body:JSON.stringify({chat_id:chatId,filename:safeName,content,caption:caption.slice(0,1024)})});
    const jj=await rr.json().catch(()=>null) as {ok:boolean;description?:string}|null;
    if(!jj?.ok)throw new Error(jj?.description??'sendDocument failed');return jj;
   }finally{clearTimeout(timer);}}
  const form=new FormData();form.append('chat_id',String(chatId));
  form.append('caption',caption.slice(0,1024));form.append('parse_mode','HTML');
  form.append('document',new Blob([content],{type:'text/plain;charset=utf-8'}),safeName);
  const r=await fetch(`https://api.telegram.org/bot${this.env.BOT_TOKEN}/sendDocument`,{method:'POST',body:form});
  const j=await r.json().catch(()=>null) as {ok:boolean;description?:string}|null;
  if(!j?.ok)throw new Error(j?.description??'sendDocument failed');return j;}
}
export const btn=(text:string,data:string):InlineButton=>({text,callback_data:data});
