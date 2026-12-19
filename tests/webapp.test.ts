import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusPage } from '../src/webapp';
import type { Env } from '../src/types';

// Minimal D1 stub: answers the stats queries statusPage runs, by SQL shape.
function fakeEnv(mode: 'ok' | 'throw'): Env {
  const db = {
    prepare(sql: string) {
      const stmt = {
        bind() { return stmt; },
        async first() {
          if (mode === 'throw') throw new Error('D1_ERROR: simulated failure');
          if (sql.includes('FROM app_settings')) return null; // stats cache miss
          if (sql.includes('FROM proxy_sources WHERE enabled=1'))
            return { n: 55, failing: 3, last: 1_797_653_000 };
          if (sql.includes('FROM proxy_deliveries')) return { n: 42 };
          if (sql.includes('FROM proxy_sources')) return { n: 55 };
          return { n: 200 };
        },
        async all() {
          if (mode === 'throw') throw new Error('D1_ERROR: simulated failure');
          if (sql.includes('GROUP BY protocol,health,secret_kind'))
            return { results: [
              { protocol: 'mtproto', health: 'verified', secret_kind: 'ee', n: 80, deliverable: 80 },
              { protocol: 'socks5', health: 'verified', secret_kind: null, n: 120, deliverable: 43 },
            ] };
          if (sql.includes('FROM configs'))
            return { results: [{ type: 'vless', n: 90, healthy: 45 }] };
          if (sql.includes('uptime_snapshots'))
            return { results: [{ deliverable: 100 }, { deliverable: 123 }] };
          return { results: [] };
        },
        async run() { return { meta: { changes: 0 } }; },
      };
      return stmt;
    },
  };
  return { DB: db, BOT_USERNAME: 'LiloProxyBot' } as unknown as Env;
}

test('statusPage renders live numbers when stats queries succeed', async () => {
  const res = await statusPage(fakeEnv('ok'));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, />123</); // deliverable proxies
  assert.match(html, />45</); // healthy configs
  assert.match(html, /mtproto: 80/);
  assert.match(html, /vless: 45\/90/);
  assert.match(html, /منبع فعال: 55 \| خطادار: 3/);
});

test('statusPage degrades instead of throwing when stats queries fail', async () => {
  // Regression: an unguarded stats query threw the whole Worker (error 1101).
  const res = await statusPage(fakeEnv('throw'));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Lilo Proxy/);
  assert.match(html, />0</);
});
