import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseVpngateCsv, vpngateToConfigs, sanitizeOvpn, parseOvpnRemote,
 parseWireguardYaml, parseConfigUri, parseV2rayText, dedupeConfigs,
 cooldownDecision } from '../src/configs';
import { parseProxyLine, parseByFormat } from '../src/proxies';

const OVPN=['client','dev tun','proto udp','remote 219.100.37.125 1195',
 'script-security 2','up /etc/evil.sh','plugin /tmp/x.so','management 127.0.0.1 7505',
 '<ca>','CERT','</ca>'].join('\n');
test('VPNGate CSV parse + SSTP derivation + ovpn sanitize',()=>{
 const b64=Buffer.from(OVPN).toString('base64');
 const csv=['*vpn_servers',
  '#HostName,IP,Score,Ping,Speed,CountryLong,CountryShort,NumVpnSessions,Uptime,TotalUsers,TotalTraffic,LogType,Operator,Message,OpenVPN_ConfigData_Base64',
  `public-vpn-1,219.100.37.125,1000,16,200000000,Japan,JP,10,999,1,1,2weeks,op,,${b64}`,
  '*'].join('\n');
 const servers=parseVpngateCsv(csv);
 assert.equal(servers.length,1);assert.equal(servers[0]!.countryShort,'JP');
 const cfgs=vpngateToConfigs(servers[0]!);
 assert.deepEqual(cfgs.map(c=>c.type),['vpngate','openvpn','sstp','l2tp','softether']);
 const sstp=cfgs[2]!;
 assert.equal(sstp.port,443);assert.equal((sstp.meta as any).username,'vpn');
 assert.equal((sstp.meta as any).password,'vpn');
 const clean=sanitizeOvpn(OVPN);
 assert.ok(!/script-security|^up |plugin|management/m.test(clean));
 assert.match(clean,/remote 219\.100\.37\.125 1195/);
 assert.deepEqual(parseOvpnRemote(OVPN),{host:'219.100.37.125',port:1195,proto:'udp'});});
test('WireGuard Clash YAML parse -> .conf',()=>{
 const yaml=`proxies:
- name: "US - New York | 194.180.34.2:51820"
  type: wireguard
  server: 194.180.34.2
  port: 51820
  ip: 10.2.0.2/32
  public-key: dQL3GTtbIcz8OhVTFpYTQd+//OcqOYg6LAFOfel2VBw=
  private-key: 8MoUyzmoRj9FUPeoip84Afmt6aHhcY/DF3h8gsZcVlc=
  allowed-ips: 0.0.0.0/0, ::/0
  mtu: 1420
  dns: 1.1.1.1`;
 const out=parseWireguardYaml(yaml);
 assert.equal(out.length,1);assert.equal(out[0]!.host,'194.180.34.2');
 assert.match(out[0]!.configText!,/\[Interface\]/);
 assert.match(out[0]!.configText!,/Endpoint = 194\.180\.34\.2:51820/);});
test('V2Ray URI parse/dedupe incl vmess/ss/hysteria2/base64 sub',()=>{
 const vmess='vmess://'+Buffer.from(JSON.stringify(
  {add:'1.2.3.4',port:'443',net:'ws',ps:'x',tls:'tls'})).toString('base64');
 assert.equal(parseConfigUri(vmess)?.type,'vmess');
 assert.equal(parseConfigUri('vless://uuid@5.6.7.8:443?security=reality#DE')?.host,'5.6.7.8');
 assert.equal(parseConfigUri('ss://YWVzLTI1Ni1nY206cGFzcw==@9.9.9.9:8388#x')?.type,'ss');
 assert.equal(parseConfigUri('hysteria2://pass@8.8.8.8:443#x')?.type,'hysteria2');
 assert.equal(parseConfigUri('trojan://pass@127.0.0.1:443#x'),null);
 const sub=Buffer.from(['vless://u@5.6.7.8:443#x','vless://u@5.6.7.8:443#x',
  'trojan://p@5.6.7.9:443#y'].join('\n')).toString('base64');
 assert.equal(dedupeConfigs(parseV2rayText(sub)).length,2);});
test('cooldown: 30min, owner bypass, replacement free',()=>{
 const now=1_000_000;
 assert.equal(cooldownDecision({lastDeliveryAt:null,replacementUntil:null},false,now).allowed,true);
 const blocked=cooldownDecision({lastDeliveryAt:now-600,replacementUntil:null},false,now);
 assert.equal(blocked.allowed,false);assert.equal(blocked.remainingSec,1200);
 assert.equal(cooldownDecision({lastDeliveryAt:now-600,replacementUntil:null},true,now).allowed,true);
 assert.equal(cooldownDecision({lastDeliveryAt:now-60,replacementUntil:now+600},false,now).replacement,true);
 assert.equal(cooldownDecision({lastDeliveryAt:now-1800,replacementUntil:null},false,now).allowed,true);});
test('telegram socks link + webproxy path server + json_links/webproxy formats',()=>{
 assert.equal(parseProxyLine('https://t.me/socks?server=1.2.3.4&port=1080')?.protocol,'socks5');
 assert.equal(parseProxyLine('tg://webproxy?server=auth.joinfo.xyz/abc123&secret=0123456789abcdef')?.host,'auth.joinfo.xyz');
 const links=parseByFormat('json_links',JSON.stringify({links:[
  'tg://webproxy?server=web.example.com&secret=0123456789abcdef',
  'https://t.me/socks?server=1.2.3.4&port=1080']}),'socks5');
 assert.equal(links.length,2);
 const novix=parseByFormat('json_webproxy',JSON.stringify({proxies:[{country:'de',latency_ms:50,
  connect_url:'https://t.me/webproxy?server=web.example.com&secret=0123456789abcdef'}]}),'webproxy');
 assert.equal(novix[0]!.country,'DE');
 const forced=parseByFormat('txt_force','http://1.2.3.4:8080','https');
 assert.equal(forced[0]!.protocol,'https');});
test('no monetization/extras in source',()=>{
 const banned=/spendCredits|sendInvoice|pre_checkout|telegram.?stars|promo|seller|shop|daily.?bonus|api.?key/i; // referral/mini-app are approved free phases
 for(const f of readdirSync('src')){
  const body=readFileSync('src/'+f,'utf8');
  assert.ok(!banned.test(body),`${f} contains monetization/extra reference`);}});
import { guideText } from '../src/guides';
import { flagEmoji, userLang } from '../src/botux';
test('guides/flag/lang',()=>{
 assert.match(guideText('wireguard','android'),/WireGuard/);
 assert.match(guideText('vless','ios'),/VLESS/);
 assert.equal(flagEmoji('DE'),'🇩🇪');
 assert.equal(userLang({state_data:'{"lang":"en"}'}),'en');
 assert.equal(userLang({state_data:null}),'fa');});
