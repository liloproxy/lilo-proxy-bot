# GitHub Actions pool pipeline

Heavy work moves off Cloudflare's free tier: GitHub Actions fetches all 55
enabled public sources every 15 minutes, dedupes, GeoIP-enriches, batch
health-checks, and publishes a verified ready pool. The Worker only
fetches/caches the pool and delivers; D1 keeps users, cooldown, favorites,
feedback, alerts and subscriptions (small data). No secrets in the repo:
sources are public and the bot token stays a Cloudflare secret.

## Publish format (chosen: rolling release assets)

`pool.json.gz` + `stats.json` + `pool.sha256` are uploaded with `--clobber`
to the fixed release tag `pool-latest`. This beats committing the pool
(96 commits/day of churn) and keeps a stable download URL:

```
https://github.com/<owner>/<repo>/releases/download/pool-latest/pool.json.gz
https://github.com/<owner>/<repo>/releases/download/pool-latest/stats.json
```

Pipeline state (source ETags, GeoIP cache, previous pool for 304 carryover)
lives in `actions/cache`, not in git. `dist-pool/` and `.pool-state/` are
gitignored.

## Health labels (honest)

- `verified` — our probe passed in Actions (SOCKS/HTTP handshake, FakeTLS
  ClientHello, WEB HTTPS-443, TCP connect for configs).
- `source_verified` — fresh from a verified source but not proven by us
  (plain MTProto, UDP types: WireGuard/Hysteria2/TUIC/L2TP/OpenVPN-UDP).
  The Worker still rechecks on delivery where the protocol allows.
- Untested/dead items never enter the ready pool. Per-protocol/type caps
  keep rare types (WEB, WireGuard) from being crowded out.

## Worker side (feature flag, default off)

`src/pool.ts` loads the pool via Cache API (10-min TTL) + in-isolate memo,
decompresses gzip, and serves delivery/stats/subscription/best from it when
`POOL_MODE=github` and the pool is fresher than `POOL_MAX_AGE_SEC`
(default 2700). Stale/unavailable pool falls back to the current D1 pool
automatically. Delivered pool items are snapshotted into D1 (one small row)
so favorites/history/report/feedback keep working. Worker cron skips
fetch/health/GeoIP/discovery while the pool is fresh.

## Exact push/deploy steps (once the repo exists)

1. Push this project to the new public repo (no `.dev.vars`, no token —
   check `git status` before the first commit).
2. Actions tab → run **Build ready pool** once manually; confirm the
   `pool-latest` release has `pool.json.gz` + `stats.json` and sane counts.
3. Verify the pool live: download `stats.json`, check `generatedAt` is
   recent and `sourcesOk` ≈ 55.
4. Only then switch the Worker: set vars in `wrangler.jsonc`
   `POOL_MODE=github`,
   `POOL_URL=https://github.com/<owner>/<repo>/releases/download/pool-latest/pool.json.gz`,
   `POOL_MAX_AGE_SEC=2700`, then `npm run deploy`.
5. Verify `/health`, `/status`, webhook info, and one `/mtproto` + one
   config delivery in Telegram. Rollback = set `POOL_MODE=off`, redeploy;
   the D1 pipeline resumes on its own.

Local smoke test (fetch/parse only, no proxy probing):
`npm run pool:build -- --no-check`
