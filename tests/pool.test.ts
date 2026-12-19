import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePool, poolFresh, filterPoolProxies, filterPoolConfigs,
 poolProxyStats, poolConfigStats, type Pool } from '../src/pool';
import type { Env } from '../src/types';

const now=1_800_000_000;
const proxy=(over:Record<string,unknown>={})=>({id:1,protocol:'mtproto',host:'1.2.3.4',
 port:443,secret:'ee00',secret_kind:'ee',country:'DE',country_name:'Germany',
 city:null,asn:null,anonymity:null,latency_ms:50,uptime_pct:null,health:'verified',
 score:90,source_ids:'["a"]',first_seen_at:now,last_seen_at:now,last_checked_at:now,
 check_failures:0,report_count:0,expires_at:now+86400,active:1,
 health_method:'faketls-clienthello',last_health_at:now,consecutive_success:1,
 consecutive_failures:0,uptime_score:90,...over});
const config=(over:Record<string,unknown>={})=>({id:2,type:'vless',host:'5.6.7.8',
 port:443,transport:'tcp',uri:'vless://x@5.6.7.8:443',config_text:null,country:'NL',
 country_name:'Netherlands',score:85,health:'verified',health_method:'tcp-connect',
 last_health_at:now,latency_ms:40,source_ids:'["b"]',meta:null,last_seen_at:now,
 expires_at:now+86400,active:1,consecutive_failures:0,report_count:0,...over});
const pool=parsePool({version:1,generatedAt:now,
 stats:{generatedAt:now,sourcesTotal:55,sourcesOk:54,sourcesFailed:1,
  proxiesTotal:3,proxiesDeliverable:2,configsTotal:2,configsHealthy:1,
  byProtocol:{mtproto:2},byType:{vless:{n:1,healthy:1}},byHealth:{verified:2},
  fakeTls:1,geoKnown:2},
 proxies:[proxy(),proxy({id:3,protocol:'socks5',secret:null,secret_kind:null,score:70}),
  proxy({id:4,health:'dead',active:0})],
 configs:[config(),config({id:5,type:'wireguard',health:'untested'})]})!;
const env={POOL_MODE:'github',POOL_URL:'https://example.com/pool.json.gz'} as Env;

test('pool parse + freshness gate',()=>{
 assert.ok(pool);
 assert.equal(parsePool({version:2}),null);
 assert.equal(parsePool(null),null);
 assert.ok(poolFresh(pool,env,now+600));
 assert.ok(!poolFresh(pool,env,now+7200)); // stale -> D1 fallback
 assert.ok(!poolFresh(null,env,now));});

test('pool proxy filtering is healthy-only',()=>{
 assert.equal(filterPoolProxies(pool,{},now).length,2);
 assert.equal(filterPoolProxies(pool,{protocol:'socks5'},now)[0]!.id,3);
 assert.equal(filterPoolProxies(pool,{fakeTlsOnly:true},now)[0]!.id,1);
 assert.equal(filterPoolProxies(pool,{country:'de'},now).length,2);
 assert.equal(filterPoolProxies(pool,{country:'FR'},now).length,0);});

test('pool config filtering + stats shape',()=>{
 assert.equal(filterPoolConfigs(pool,{healthyOnly:true},now).length,1);
 assert.equal(filterPoolConfigs(pool,{types:['vless','wireguard']},now).length,2);
 const ps=poolProxyStats(pool);
 assert.equal(ps.deliverable,2);assert.equal(ps.sources,54);
 assert.deepEqual(poolConfigStats(pool).byType,[{type:'vless',n:1,healthy:1}]);});
