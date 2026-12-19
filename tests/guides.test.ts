import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guideFor, guideText, deliveryGuideButtons, GUIDE_PROTOCOLS,
 PLATFORMS } from '../src/guides';
import { helpTextFor, mainMenu, sectionMenu, welcomeText } from '../src/menus';
import type { UserRow } from '../src/types';

const OFFICIAL=/^https:\/\/(play\.google\.com|apps\.apple\.com|github\.com\/(2dust|hiddify)\/|www\.wireguard\.com|openvpn\.net|tunnelblick\.net|www\.softether\.org|telegram\.org)/;

test('guide coverage: every protocol x platform has app + steps fa/en',()=>{
 for(const proto of GUIDE_PROTOCOLS)for(const plat of PLATFORMS){
  const g=guideFor(proto,plat);
  assert.ok(g.app.name.length>1,`${proto}/${plat} app`);
  assert.ok(g.stepsFa.length>=3&&g.stepsEn.length>=3,`${proto}/${plat} steps`);
  assert.ok(g.errorsFa.length>10&&g.errorsEn.length>10,`${proto}/${plat} errors`);
  if(g.app.url)assert.match(g.app.url,OFFICIAL,`${proto}/${plat} official url`);
  if(g.alt?.url)assert.match(g.alt.url,OFFICIAL,`${proto}/${plat} alt url`);
  const fa=guideText(proto,plat,'fa'),en=guideText(proto,plat,'en');
  assert.match(fa,/آموزش اتصال/);assert.match(en,/How to connect/);
  assert.ok(fa.length<1600&&en.length<1600,`${proto}/${plat} not a wall of text`);
 }});

test('recommended apps per family',()=>{
 assert.equal(guideFor('vless','android').app.name,'v2rayNG');
 assert.equal(guideFor('vless','ios').app.name,'Streisand');
 assert.equal(guideFor('hysteria2','windows').app.name,'v2rayN');
 assert.match(guideFor('wireguard','android').app.name,/WireGuard/);
 assert.match(guideFor('openvpn','ios').app.name,/OpenVPN/);
 assert.equal(guideFor('mtproto','android').noApp,true);
 assert.match(guideFor('sstp','ios').stepsFa.join(' '),/برنامه رایگان خوب/);
 assert.match(guideFor('sstp','windows').app.name,/ویندوز/);
});

test('delivery buttons: download + tutorial, or device prompt when unknown',()=>{
 const known=deliveryGuideButtons('vless','android','fa').flat();
 assert.ok(known.some(b=>b.url&&OFFICIAL.test(b.url)));
 assert.ok(known.some(b=>b.callback_data==='guide2:vless:android'));
 const unknown=deliveryGuideButtons('vless',null,'fa').flat();
 assert.ok(unknown.some(b=>b.callback_data==='device'));
 const tg=deliveryGuideButtons('mtproto','ios','en').flat();
 assert.ok(tg.some(b=>b.callback_data==='guide2:mtproto:ios'));
});

test('copy style: clear terminology, short buttons, no jargon wall',()=>{
 const u={telegram_id:1,first_name:'Lilo',role:'user',state_data:null,
  banned:0,unlimited:0} as unknown as UserRow;
 const texts=[welcomeText(u,30,'fa'),welcomeText(u,30,'en'),
  helpTextFor('fa',30),helpTextFor('en',30)];
 for(const t of texts){assert.ok(!t.includes('کول‌داون'));assert.ok(t.length<1400);}
 const rows=[...mainMenu(u),...sectionMenu('more',u),...sectionMenu('vpn',u)];
 for(const b of rows.flat())assert.ok(b.text.length<=32,`button too long: ${b.text}`);
 assert.match(helpTextFor('fa',30),/\/apps/);
 assert.match(helpTextFor('fa',30),/\/device/);
});
