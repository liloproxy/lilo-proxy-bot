import type { Env, UserRow } from './types';
import type { Telegram } from './telegram';
import { backMenu } from './menus';
import { esc, chunkText } from './utils';
export interface Ctx{env:Env;tg:Telegram;chatId:number;user:UserRow;cmd:string;args:string[];raw:string;rest:string;}
export async function reply(ctx:Ctx,text:string,buttons=backMenu){
 const parts=chunkText(text);for(let i=0;i<parts.length;i++)await ctx.tg.send(ctx.chatId,parts[i]!,i===parts.length-1?buttons:undefined);}
export const code=(s:string)=>`<code>${esc(s)}</code>`;
export async function replyCode(ctx:Ctx,title:string,body:string){
 await reply(ctx,`${title}\n\n${code(body.slice(0,3500))}`);}
