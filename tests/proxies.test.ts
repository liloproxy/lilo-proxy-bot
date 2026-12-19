import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMtprotoLink, parseWebproxyLink, parseProxyLine, parseTxtList, parseMonosansJson,
 parseProxmintJson, dedupeParsed, scoreProxy, isExpired, isPublicHost, mtprotoLink, webproxyLink,
 socksLink, proxyToLine } from '../src/proxies';
import { checkSocks5, checkSocks4, checkHttpProxy, checkMtproto, checkWebProxy,
 fakeTlsDomain, buildClientHello, isDeliverable, needsRecheck,
 type ProxySocket, type SocketFactory } from '../src/healthcheck';
import type { ProxyRow } from '../src/proxystore';

const EE='ee'+'a'.repeat(32)+Buffer.from('www.google.com').toString('hex');
test('MTProto link parsing incl FakeTLS/dd/plain',()=>{
 const p=parseMtprotoLink(`tg://proxy?server=185.167.97.55&port=443&secret=${EE}`);
 assert.equal(p?.protocol,'mtproto');assert.equal(p?.secretKind,'ee');assert.equal(p?.port,443);
 assert.equal(parseMtprotoLink('https://t.me/proxy?server=1.2.3.4&port=8080&secret=dd'+'b'.repeat(32))?.secretKind,'dd');
 assert.equal(parseMtprotoLink('tg://proxy?server=127.0.0.1&port=443&secret='+'a'.repeat(32)),null);
 assert.equal(parseMtprotoLink('tg://proxy?server=1.2.3.4&port=99999&secret='+'a'.repeat(32)),null);
 assert.match(mtprotoLink(p!),/^https:\/\/t\.me\/proxy\?/);
});
test('WEB proxy link parsing (server + hostname params)',()=>{
 const p=parseWebproxyLink('tg://webproxy?server=web-de3.tgproxy.pink&secret=abc123secret');
 assert.equal(p?.protocol,'webproxy');assert.equal(p?.host,'web-de3.tgproxy.pink');assert.equal(p?.port,443);
 assert.equal(parseWebproxyLink('https://t.me/webproxy?hostname=example.com&secret=xyzsecret1')?.host,'example.com');
 assert.equal(parseWebproxyLink('tg://webproxy?server=localhost&secret=abc123secret'),null);
 assert.match(webproxyLink(p!),/t\.me\/webproxy/);
 assert.match(socksLink({host:'1.2.3.4',port:1080}),/t\.me\/socks/);
});
test('txt/scheme/ipport parsing + credentialed/private rejection',()=>{
 assert.equal(parseProxyLine('socks5://8.8.8.8:1080')?.protocol,'socks5');
 assert.equal(parseProxyLine('8.8.4.4:8080','http')?.protocol,'http');
 assert.equal(parseProxyLine('http://user:pass@8.8.8.8:8080'),null);
 assert.equal(parseProxyLine('192.168.1.1:8080'),null);
 assert.equal(parseProxyLine('10.0.0.1:1080','socks5'),null);
 assert.equal(isPublicHost('169.254.169.254'),false);
 const list=parseTxtList('# comment\n8.8.8.8:8080\nbad line\nsocks4://8.8.4.4:4145\n','http');
 assert.equal(list.length,2);
});
test('JSON parsers: monosans + proxmint metadata',()=>{
 const mono=parseMonosansJson(JSON.stringify([{protocol:'socks5',username:null,password:null,
  host:'5.23.104.251',port:1080,timeout:0.2,asn:{autonomous_system_organization:'ISP'},
  geolocation:{country:{iso_code:'RU'},city:{names:{en:'Ryazan'}}}},
  {protocol:'http',username:'u',password:'p',host:'1.2.3.4',port:80}]));
 assert.equal(mono.length,1);assert.equal(mono[0]!.country,'RU');assert.equal(mono[0]!.latencyMs,200);
 const pm=parseProxmintJson(JSON.stringify({proxies:[{ip:'20.98.234.24',port:8080,protocol:'http',
  country:'us',countryName:'United States',anonymity:'elite',latencyMs:412,uptimePct:99}]}));
 assert.equal(pm[0]!.country,'US');assert.equal(pm[0]!.uptimePct,99);
});
test('dedupe + scoring + expiry',()=>{
 const a=parseProxyLine('socks5://8.8.8.8:1080')!;
 assert.equal(dedupeParsed([a,a,{...a,port:1081}]).length,2);
 const hi=scoreProxy({trustTier:90,verified:true,latencyMs:100,uptimePct:99,ageHours:0,
  protocol:'mtproto',port:443,secretKind:'ee',failures:0,reports:0,health:'verified'});
 const lo=scoreProxy({trustTier:40,verified:false,latencyMs:3000,ageHours:30,
  protocol:'http',port:8080,failures:2,reports:1,health:'untested'});
 assert.ok(hi>80&&lo<30,`${hi} vs ${lo}`);
 assert.equal(isExpired(0,49*3600),true);assert.equal(isExpired(0,3600),false);
 assert.match(proxyToLine({protocol:'socks5',host:'8.8.8.8',port:1080}),/^socks5:\/\//);
});
// Fake socket factory scripting replies per write
function fakeFactory(replies:Uint8Array[]):SocketFactory{
 return async()=>{let i=0;const s:ProxySocket={
  async write(){},async read(){return replies[i++]??new Uint8Array();},async close(){}};return s;};}
const enc=new TextEncoder();
test('protocol handshakes: socks5/socks4/http/https',async()=>{
 assert.equal((await checkSocks5('h',1080,fakeFactory([new Uint8Array([5,0]),new Uint8Array([5,0,0,1,1,2,3,4,0,80])]))).ok,true);
 assert.equal((await checkSocks5('h',1080,fakeFactory([new Uint8Array([5,255])]))).ok,false);
 assert.equal((await checkSocks4('h',4145,fakeFactory([new Uint8Array([0,0x5a,0,80,1,2,3,4])]))).ok,true);
 assert.equal((await checkHttpProxy('h',8080,fakeFactory([enc.encode('HTTP/1.0 200 OK\r\n\r\n')]))).ok,true);
 assert.equal((await checkHttpProxy('h',8080,fakeFactory([enc.encode('HTTP/1.1 200 Connection Established\r\n\r\n')]),true)).ok,true);
 assert.equal((await checkHttpProxy('h',8080,fakeFactory([enc.encode('garbage')]))).ok,false);
});
test('FakeTLS domain + ClientHello + MTProto probe',async()=>{
 assert.equal(fakeTlsDomain(EE),'www.google.com');
 const hello=buildClientHello('www.google.com');
 assert.equal(hello[0],0x16);assert.ok(hello.length>50);
 assert.ok(Buffer.from(hello).includes('www.google.com'));
 const ok=await checkMtproto({host:'h',port:443,secret:EE,secret_kind:'ee'},
  fakeFactory([new Uint8Array([0x16,3,3,0,40])]),false);
 assert.equal(ok.ok,true);assert.equal(ok.method,'faketls-clienthello');
 const plainNoSource=await checkMtproto({host:'h',port:443,secret:'a'.repeat(32),secret_kind:'plain'},
  fakeFactory([]),false);
 assert.equal(plainNoSource.ok,false);
 const plainSource=await checkMtproto({host:'h',port:443,secret:'a'.repeat(32),secret_kind:'plain'},
  fakeFactory([]),true);
 assert.equal(plainSource.ok,true);
});
test('WEB proxy HTTPS443 check (mocked fetch)',async()=>{
 const okFetch=(async()=>new Response('hi',{status:200})) as typeof fetch;
 assert.equal((await checkWebProxy('web.example.com',okFetch)).ok,true);
 const badFetch=(async()=>{throw new Error('TLS fail');}) as typeof fetch;
 assert.equal((await checkWebProxy('web.example.com',badFetch)).ok,false);
});
function row(patch:Partial<ProxyRow>):ProxyRow{
 const now=Math.floor(Date.now()/1000);
 return{id:1,protocol:'mtproto',host:'1.2.3.4',port:443,secret:'a'.repeat(32),secret_kind:'plain',
  country:null,country_name:null,city:null,asn:null,anonymity:null,latency_ms:100,uptime_pct:null,
  health:'verified',score:80,source_ids:'[1]',first_seen_at:now-3600,last_seen_at:now-60,
  last_checked_at:now-60,check_failures:0,report_count:0,expires_at:now+3600,active:1,
  health_method:'tcp+source-verified',last_health_at:now-60,consecutive_success:1,
  consecutive_failures:0,uptime_score:60,...patch};}
test('strict healthy-only gate + TTL + recheck threshold',()=>{
 const now=Math.floor(Date.now()/1000);
 assert.equal(isDeliverable(row({}),now),true);
 assert.equal(isDeliverable(row({health:'untested',last_health_at:null}),now),false);
 assert.equal(isDeliverable(row({health:'dead'}),now),false);
 assert.equal(isDeliverable(row({health:'quarantine'}),now),false);
 assert.equal(isDeliverable(row({last_health_at:now-7200,health:'verified',last_seen_at:now-7200}),now),false);
 assert.equal(isDeliverable(row({health:'source_verified',last_health_at:null,last_seen_at:now-600}),now),true);
 assert.equal(isDeliverable(row({health:'source_verified',last_health_at:null,last_seen_at:now-3600}),now),false);
 assert.equal(needsRecheck(row({last_health_at:now-60}),now),false);
 assert.equal(needsRecheck(row({last_health_at:now-3600}),now),true);
 assert.equal(needsRecheck(row({last_health_at:null}),now),true);
});
