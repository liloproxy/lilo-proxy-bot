import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPublicHost, isSafeSourceUrl, parseByFormat, parseProxyLine, validCountry } from '../src/proxies';
import { sanitizeOvpn, parseConfigUri, parseWireguardYaml, parseVpngateCsv } from '../src/configs';
import { chunkText, csvEscape, esc } from '../src/utils';
import { rotateDaily } from '../src/proxystore';

test('audit: private/reserved/octal hosts rejected',()=>{
 assert.equal(isPublicHost('0177.0.0.1'),false);
 assert.equal(isPublicHost('192.0.2.10'),false);
 assert.equal(isPublicHost('198.51.100.10'),false);
 assert.equal(isPublicHost('203.0.113.10'),false);
 assert.equal(isPublicHost('100.64.0.1'),false);
 assert.equal(isPublicHost('host.internal'),false);
 assert.equal(isPublicHost('8.8.8.8'),true);
});
test('audit: source URL SSRF guard',()=>{
 assert.equal(isSafeSourceUrl('https://raw.githubusercontent.com/a/b/main/x.txt'),true);
 assert.equal(isSafeSourceUrl('https://127.0.0.1/x'),false);
 assert.equal(isSafeSourceUrl('http://raw.githubusercontent.com/x'),false);
 assert.equal(isSafeSourceUrl('https://user:pass@raw.githubusercontent.com/x'),false);
 assert.equal(isSafeSourceUrl('https://raw.githubusercontent.com:8443/x'),false);
});
test('audit: txt_force never relabels MTProto as https',()=>{
 const out=parseByFormat('txt_force','tg://proxy?server=1.2.3.4&port=443&secret='+'a'.repeat(32),'https');
 assert.equal(out.length,0);
});
test('audit: generic JSON null items do not crash; mtproto needs secret',()=>{
 const out=parseByFormat('json_generic',JSON.stringify([null,42,
  {protocol:'mtproto',host:'1.2.3.4',port:443},
  {protocol:'socks5',host:'8.8.8.8',port:1080,country:'GERMANY'}]),'http');
 assert.equal(out.length,1);assert.equal(out[0]!.country,'DE');
 assert.equal(validCountry('Germany'),'DE');assert.equal(validCountry('XX'),undefined);
});
test('audit: ovpn allowlist strips paths/scripts/downgrade helpers',()=>{
 const clean=sanitizeOvpn(['client','dev tun','proto udp','remote 1.2.3.4 1194',
  'auth-user-pass /etc/passwd','script-security 2','up /tmp/x.sh','plugin /tmp/x.so',
  'management 127.0.0.1 7505','route 10.0.0.0 255.0.0.0','dhcp-option DNS 8.8.8.8',
  'ca /etc/ca.crt','<ca>','CERT','</ca>'].join('\n'));
 assert.match(clean,/remote 1\.2\.3\.4 1194/);
 assert.ok(!/auth-user-pass|script-security|plugin|management|route |dhcp-option|\/etc\//.test(clean));
 assert.match(clean,/<ca>/);
});
test('audit: WireGuard yaml rejects injected/invalid fields',()=>{
 const bad=`- name: x\n  type: wireguard\n  server: 1.2.3.4\n  port: 51820\n  ip: 10.0.0.2/32\n  public-key: not-a-key\n  private-key: also-bad`;
 assert.equal(parseWireguardYaml(bad).length,0);
});
test('audit: config URI edge cases',()=>{
 assert.equal(parseConfigUri('ssh://user:pass@1.2.3.4:22'),null);
 assert.equal(parseConfigUri('trojan://p@5.6.7.8:443#%E0%A4%A')?.type,'trojan');
 const legacy='ss://'+Buffer.from('aes-256-gcm:pass@9.9.9.9:8388').toString('base64')+'#x';
 assert.equal(parseConfigUri(legacy)?.host,'9.9.9.9');
 assert.equal(parseConfigUri('naive+https://u:p@5.6.7.8:443#x')?.type,'naive');
 assert.equal(parseConfigUri('vless://u@127.0.0.1:443'),null);
});
test('audit: VPNGate quoted CSV fields',()=>{
 const ovpn=Buffer.from('client\nremote 219.100.37.125 1195\n').toString('base64');
 const csv=['*vpn_servers','#HostName,IP,Score,Ping,Speed,CountryLong,CountryShort,NumVpnSessions,Uptime,TotalUsers,TotalTraffic,LogType,Operator,Message,OpenVPN_ConfigData_Base64',
  `h,219.100.37.125,1,10,100,Japan,JP,1,1,1,1,2weeks,"op, erator","msg, with comma",${ovpn}`,'*'].join('\n');
 assert.equal(parseVpngateCsv(csv).length,1);
});
test('audit: HTML chunking on line boundaries + escaping + csv formula',()=>{
 const parts=chunkText('<code>'+'a'.repeat(100)+'</code>\n'+'b'.repeat(4000),3500);
 assert.ok(parts.every(p=>p.length<=3500));
 assert.equal(esc('<a href="x">&'), '&lt;a href=&quot;x&quot;&gt;&amp;');
 assert.equal(csvEscape('=2+5'),"'=2+5");
 assert.equal(csvEscape('a,b'),'"a,b"');
});
test('audit: no third-party QR leak; inline carries no secret',()=>{
 const botux=readFileSync('src/botux.ts','utf8');
 const handlers=readFileSync('src/handlers.ts','utf8');
 assert.ok(!botux.includes('qrserver'));
 assert.ok(!handlers.includes('proxyToLine'));
});
test('audit: daily rotation covers tail of large feeds',()=>{
 const list=Array.from({length:6000},(_,i)=>i);
 const day1=rotateDaily(list,86400).slice(0,2500);
 const day2=rotateDaily(list,2*86400).slice(0,2500);
 assert.ok(day1.includes(2500));assert.ok(day2.includes(5000));
});
test('audit: atomic cooldown claim present',()=>{
 const cd=readFileSync('src/cooldown.ts','utf8');
 assert.match(cd,/claim_token/);
 assert.match(cd,/claim_until IS NULL OR claim_until<=/);
});
