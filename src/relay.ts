import type { Env } from './types';
// Optional localhost fetch relay for local VM launch where workerd has no
// egress-proxy support. Unset on Cloudflare (direct fetch is used there).
export function relayFetch(env: Env): typeof fetch {
  const base = env.FETCH_RELAY_URL?.replace(/\/$/, '');
  if (!base) return fetch;
  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((v, k) => { headers[k] = v; });
    const r = await fetch(base + '/fetch', {
      method: 'POST', headers: { 'content-type': 'application/json', ...(env.FETCH_RELAY_SECRET?{'x-lilo-relay-secret':env.FETCH_RELAY_SECRET}:{}) },
      body: JSON.stringify({ url, method: init.method ?? 'GET', headers,
        body: typeof init.body === 'string' ? init.body : undefined }),
      signal: init.signal ?? undefined,
    });
    const j = await r.json() as { status: number; headers?: Record<string,string>; body_b64?: string; error?: string };
    if (j.error) throw new Error(j.error);
    const bytes = j.body_b64 ? Uint8Array.from(atob(j.body_b64), c => c.charCodeAt(0)) : new Uint8Array();
    return new Response(bytes, { status: j.status, headers: j.headers });
  }) as typeof fetch;
}
