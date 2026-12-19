import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedbackRate, smartScore, sparkline, parseGeoBatch,
 discoveryTrust, referralBonusAfter } from '../src/phases';
import { effectiveCooldownSec } from '../src/cooldown';
import { validateInitData, makeSubToken, sha256hex } from '../src/webapp';

test('feedback rate is smoothed and monotonic',()=>{
 assert.equal(feedbackRate(0,0),0.5);
 assert.ok(feedbackRate(10,0)>feedbackRate(1,0));
 assert.ok(feedbackRate(0,10)<0.2);});
test('smart score rewards feedback, operator success, low latency',()=>{
 const base={score:80,latencyMs:500,ageMin:60,fbOk:0,fbBad:0,opOk:0,opBad:0};
 assert.ok(smartScore({...base,fbOk:20})>smartScore(base));
 assert.ok(smartScore({...base,opOk:20})>smartScore({...base,opBad:20}));
 assert.ok(smartScore({...base,latencyMs:50})>smartScore({...base,latencyMs:1900}));});
test('referral cooldown bonus floors at 5 minutes',()=>{
 assert.equal(effectiveCooldownSec(1800,0),1800);
 assert.equal(effectiveCooldownSec(1800,10),1200);
 assert.equal(effectiveCooldownSec(1800,25),300);
 assert.equal(effectiveCooldownSec(1800,100),300);
 assert.equal(effectiveCooldownSec(0,10),0);
 assert.equal(referralBonusAfter(20),25);});
test('geo batch parsing keeps only successes',()=>{
 const rows=parseGeoBatch([
  {status:'success',query:'1.2.3.4',countryCode:'DE',country:'Germany',city:'Berlin',as:'AS123 X'},
  {status:'fail',query:'5.6.7.8'},null,'junk']);
 assert.equal(rows.length,1);
 assert.equal(rows[0]!.country,'DE');
 assert.deepEqual(parseGeoBatch({}),[]);});
test('sparkline and discovery trust',()=>{
 assert.equal(sparkline([]),'—');
 assert.equal(sparkline([1,2,3]).length,3);
 const now=1_800_000_000;
 assert.ok(discoveryTrust(1000,now-86400,now)>discoveryTrust(0,now-80*86400,now));
 assert.ok(discoveryTrust(100000,now,now)<=60);});
test('subscription token shape and hash',async()=>{
 const t=makeSubToken();
 assert.match(t,/^lilo_[a-f0-9]{48}$/);
 assert.equal((await sha256hex(t)).length,64);
 assert.notEqual(makeSubToken(),makeSubToken());});
test('mini app initData HMAC validation',async()=>{
 const botToken='123456:test-token';
 const user=JSON.stringify({id:42,first_name:'Lilo'});
 const authDate=1_800_000_000;
 const params=new URLSearchParams({auth_date:String(authDate),query_id:'AAE',user});
 const pairs=[...params.entries()].sort(([a],[b])=>a<b?-1:1)
  .map(([k,v])=>`${k}=${v}`).join('\n');
 const enc=new TextEncoder();
 const sk=await crypto.subtle.importKey('raw',enc.encode('WebAppData'),
  {name:'HMAC',hash:'SHA-256'},false,['sign']);
 const secret=await crypto.subtle.sign('HMAC',sk,enc.encode(botToken));
 const key=await crypto.subtle.importKey('raw',secret,
  {name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,enc.encode(pairs));
 const hash=[...new Uint8Array(sig)].map(b=>b.toString(16).padStart(2,'0')).join('');
 params.set('hash',hash);
 const ok=await validateInitData(params.toString(),botToken,authDate+60);
 assert.equal(ok?.id,42);
 // tampered user must fail
 params.set('user',JSON.stringify({id:999}));
 assert.equal(await validateInitData(params.toString(),botToken,authDate+60),null);
 // expired must fail
 params.set('user',user);
 assert.equal(await validateInitData(params.toString(),botToken,authDate+90000),null);});
