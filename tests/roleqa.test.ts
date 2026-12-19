import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mainMenu, sectionMenu, welcomeText, helpTextFor, langOf } from '../src/menus';
import { guideText, GUIDE_PROTOCOLS, PLATFORMS } from '../src/guides';
import { botCommand, botCallback, methodFa } from '../src/botux';
import { claimCooldown } from '../src/cooldown';
import type { Env, UserRow } from '../src/types';

const user=(role:UserRow['role']='user',extra:Partial<UserRow>={}):UserRow=>({
 telegram_id:111,username:'u',first_name:'Test',last_name:null,language_code:'fa',
 role,credits:0,unlimited:0,vip_until:null,banned:0,referred_by:null,state:null,
 state_data:null,created_at:1,updated_at:1,last_seen_at:1,...extra});

// Minimal D1 stub: pattern-matched answers for the flows under test.
function fakeEnv(opts:{maintenance?:boolean;targetUser?:unknown}={}){
 const sent:{chat:number;text:string;buttons?:unknown}[]=[];
 const settings=new Map<string,string>();
 if(opts.maintenance)settings.set('maintenance','1');
 const db={
  prepare(sql:string){let binds:unknown[]=[];
   const stmt={
    bind(...b:unknown[]){binds=b;return stmt;},
    async first(){
     if(sql.includes("key='maintenance'"))return settings.has('maintenance')?{value:settings.get('maintenance')}:null;
     if(sql.includes("key='cooldown_sec'"))return null;
     if(sql.includes('FROM users WHERE telegram_id'))return opts.targetUser??null;
     if(sql.includes('COUNT(*) n,SUM(banned)'))return{n:7,banned:1};
     if(sql.includes('COUNT(*) n FROM (SELECT created_at'))return{n:3};
     if(sql.includes('consecutive_failures>0'))return{n:1};
     if(sql.includes('COUNT(*) n FROM users WHERE banned=0'))return{n:7};
     if(sql.includes('SELECT value FROM app_settings'))return settings.has(String(binds[0]))?{value:settings.get(String(binds[0]))}:null;
     return{n:0};
    },
    async all(){
     if(sql.includes('FROM proxies WHERE active=1 AND expires_at>? GROUP BY protocol'))return{results:[]};
     if(sql.includes('GROUP BY health'))return{results:[]};
     if(sql.includes('FROM configs WHERE active=1'))return{results:[]};
     if(sql.includes('FROM proxy_sources'))return{results:[]};
     return{results:[]};
    },
    async run(){
     if(sql.includes('INSERT INTO app_settings')||sql.includes('INSERT OR REPLACE INTO app_settings'))
      settings.set(String(binds[0]),String(binds[1]));
     if(sql.includes('DELETE FROM app_settings'))settings.delete(String(binds[0]));
     return{meta:{changes:1}};
    }};
   return stmt;},
  async batch(stmts:unknown[]){return stmts.map(()=>({meta:{changes:1}}));}};
 const env={DB:db,BOT_TOKEN:'x',WEBHOOK_SECRET:'s',OWNER_IDS:'999',ADMIN_IDS:'555',
  BOT_USERNAME:'LiloProxyBot'} as unknown as Env;
 const tg={async send(chat:number,text:string,buttons?:unknown){sent.push({chat,text,buttons});return{};},
  async sendDocument(){return{};}};
 return{env,tg,sent,settings};
}
const ctx=(env:Env,tg:unknown,u:UserRow,cmd:string,args:string[]=[],rest='')=>
 ({env,tg,chatId:u.telegram_id,user:u,cmd,args,raw:cmd+' '+rest,rest}) as never;

test('role-qa user: compact sectioned menu, all categories reachable',()=>{
 const rows=mainMenu(user());
 assert.ok(rows.length<=7,'main menu must fit a phone screen');
 const data=rows.flat().map(b=>(b as {callback_data?:string}).callback_data);
 for(const s of ['menu:tg','menu:vpn','menu:v2ray','menu:general','menu:more'])
  assert.ok(data.includes(s),s);
 const all=['tg','vpn','v2ray','general','more']
  .flatMap(s=>sectionMenu(s,user()).flat().map(b=>(b as {callback_data?:string}).callback_data));
 for(const c of ['getproxy:mtproto','getproxy:webproxy','getproxy:tgsocks','getproxy:faketls',
  'getconfig:vpngate','getconfig:sstp','getconfig:openvpn','getconfig:wireguard',
  'getconfig:l2tp','getconfig:softether','getconfig:v2ray','getconfig:vless',
  'getconfig:vmess','getconfig:trojan','getconfig:ss','getconfig:hysteria2',
  'getproxy:socks5','getproxy:socks4','getproxy:http','getproxy:https',
  'sub:clash','sub:singbox','sub:sub64','countries','favorites','history'])
  assert.ok(all.includes(c)||data.includes(c),c);
 assert.ok(!mainMenu(user()).flat().some(b=>(b as {callback_data?:string}).callback_data==='admin'));
 assert.ok(mainMenu(user('owner')).flat().some(b=>(b as {callback_data?:string}).callback_data==='admin'));
});
test('role-qa user: welcome/help use configured cooldown + language',()=>{
 assert.match(welcomeText(user(),45),/۴۵ دقیقه/);
 assert.match(welcomeText(user(),45),/MTProto/);
 assert.match(helpTextFor('fa',45),/۴۵ دقیقه/);
 assert.match(helpTextFor('en',45),/45 minutes/);
 assert.equal(langOf({state_data:'{"lang":"en"}'}),'en');
 assert.match(mainMenu(user('user',{state_data:'{"lang":"en"}'})).flat()[0]!.text,/Best connection/);
});
test('role-qa user: every guide protocol/platform has real content',()=>{
 for(const p of GUIDE_PROTOCOLS)for(const plat of PLATFORMS){
  const t=guideText(p,plat);
  assert.ok(!t.includes('هنوز نیست'),`${p}/${plat}`);
  assert.ok(t.length>80,`${p}/${plat}`);}
 assert.equal(methodFa('tcp-connect'),'اتصال TCP');
});
test('role-qa user: maintenance blocks normal user, owner bypasses',async()=>{
 const{env}=fakeEnv({maintenance:true});
 const blocked=await claimCooldown(env,user());
 assert.equal(blocked.allowed,false);assert.match(blocked.error??'',/تعمیرات/);
 const owner=await claimCooldown(env,user('owner'));
 assert.equal(owner.allowed,true);
});
test('role-qa admin: ban of nonexistent user does not claim success',async()=>{
 const{env,tg,sent}=fakeEnv();
 const ok=await botCommand(ctx(env,tg,user('owner'),'/ban',['424242']));
 assert.equal(ok,true);
 assert.match(sent.at(-1)!.text,/ثبت نشده/);
});
test('role-qa admin: broadcast needs preview/confirm, cancel clears it',async()=>{
 const{env,tg,sent,settings}=fakeEnv();
 await botCommand(ctx(env,tg,user('owner'),'/broadcast',[],'سلام همه'));
 assert.match(sent.at(-1)!.text,/پیش‌نمایش/);
 assert.ok(settings.has('broadcast_pending_111'));
 await botCallback(ctx(env,tg,user('owner'),''),'admin:broadcast_cancel');
 assert.ok(!settings.has('broadcast_pending_111'));
});
test('role-qa admin: non-owner admin cannot broadcast/ban/maintenance',async()=>{
 const{env,tg,sent}=fakeEnv();
 for(const cmd of ['/broadcast','/ban','/maintenance','/refresh','/setcooldown']){
  sent.length=0;
  await botCommand(ctx(env,tg,user('admin'),cmd,['1'],'x'));
  assert.match(sent.at(-1)!.text,/فقط برای مالک/,cmd);}
 sent.length=0;
 await botCallback(ctx(env,tg,user('admin'),''),'admin:refreshall_confirm');
 assert.match(sent.at(-1)!.text,/فقط مالک/);
});
test('role-qa admin: panel shows users/deliveries/failing/maintenance',async()=>{
 const{env,tg,sent}=fakeEnv();
 await botCommand(ctx(env,tg,user('owner'),'/admin'));
 const t=sent.at(-1)!.text;
 assert.match(t,/کاربر/);assert.match(t,/تحویل ۲۴س/);
 assert.match(t,/خطادار/);assert.match(t,/تعمیرات/);
});
test('role-qa: group/inline/banned guards in handlers',()=>{
 const src=readFileSync('src/handlers.ts','utf8');
 assert.match(src,/switch_pm_text/);
 assert.ok(!src.includes("type:'article'"),'inline must not post article into chat');
 assert.match(src,/delete_my_data_confirm/);
 assert.match(src,/guide2/);
 const botux=readFileSync('src/botux.ts','utf8');
 assert.match(botux,/admin:broadcast_confirm/);
 assert.match(botux,/\/sourcehealth/);
 assert.match(botux,/\/maintenance/);
 assert.match(botux,/\/import/);
});
