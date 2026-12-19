# Lilo Proxy — Local Launch (Muse VM, free)

@LiloProxyBot is live from this VM. No Cloudflare account/purchase needed for
this mode. **Fully automatic: nobody manually checks or adds proxies.**

## Automation (the important part)

Three enabled systemd services run everything without human action:

| Service | Role |
|---|---|
| `lilo-proxy-worker.service` | Worker + local D1 (`wrangler dev --local`, 127.0.0.1:8787) |
| `lilo-proxy-polling.service` | Telegram long-polling bridge → Worker `/webhook`; also localhost relay (127.0.0.1:8788) for Telegram API calls, GitHub source fetches, and proxy health checks (workerd cannot use the VM egress proxy directly) |
| `lilo-proxy-cron.service` | **Automatic scheduler loop: triggers the Worker's scheduled handler every 15 minutes** (first run ~20s after start) |

Every automatic 15-minute cycle (`runCron` in `src/cron.ts`):

1. Fetches due GitHub proxy sources (per-source interval 30–720 min, batches
   of 4 per cycle), parses MTProto/WEB/SOCKS/HTTP/JSON, dedupes, updates
   scores/rankings and provenance in D1.
2. Health-checks a batch of proxies (protocol handshake / TCP+source /
   HTTPS443 via the relay), records method/latency/result, quarantines or
   deactivates failures.
3. Expires stale proxies (48h), sends top-proxy alerts, subscription
   reminders, broadcast batches, monitor checks.
4. Delivery (`/mtproto`, `/proxy`, …) rechecks stale candidates at delivery
   time and fails over to the next healthy proxy — only currently healthy
   proxies are sent.

Verified automatic cycle on 2026-12-18 ~21:15–21:20 UTC: all 8 enabled
sources refreshed OK (radikal-top100 100, radikal-resilient 617,
solispirit-verified 76, monosans-json 1987, proxmint-json 1405,
maximilian-all 733, therealwh-mtproto 198, therealwh-web 6), producing
11,801 active proxies, 4,103 in the healthy pool (MTProto 789, HTTP 1664,
HTTPS 38, SOCKS4 989, SOCKS5 623; WEB 6 untested until checked). A simulated
owner `/mtproto` delivered a verified MTProto proxy. Three huge untested
fallback sources (thespeedx-http, thespeedx-socks5, hookzof-socks5) were
disabled locally to keep cycles fast; re-enable in `proxy_sources` if wanted.

## Secrets

- Bot token + generated `WEBHOOK_SECRET` live only in `.dev.vars`
  (chmod 600, gitignored). Never commit or paste them.
- `OWNER_IDS` is set to the owner's Telegram numeric ID (identified from the
  first `/start` update in polling logs).
- `.dev.vars` also sets `TELEGRAM_API_BASE`/`FETCH_RELAY_URL` to the
  localhost relay. Unset those on Cloudflare.

## Operate

```bash
systemctl status lilo-proxy-worker lilo-proxy-polling lilo-proxy-cron
systemctl restart lilo-proxy-worker lilo-proxy-polling lilo-proxy-cron
journalctl -u lilo-proxy-polling -f        # updates (sender id/command, no token)
curl http://127.0.0.1:8787/health
# manual extra refresh cycle (same job the scheduler runs):
curl "http://127.0.0.1:8787/cdn-cgi/local/scheduled?cron=*/15+*+*+*+*"
cd ~/workspace/telegram-proxy-bot
npx wrangler d1 execute lilo-proxy-db --local \
  --command "SELECT protocol,health,COUNT(*) n FROM proxies WHERE active=1 GROUP BY protocol,health"
```

Unit files are versioned in `deploy/local/` and installed to
`/etc/systemd/system/`. They pass through the VM egress-proxy environment
(`PassEnvironment=...`); after a VM reboot/replacement, re-import it with
`systemctl set-environment https_proxy=... http_proxy=...` (values from the
shell env) and reinstall units from `deploy/local/`. Local D1 state is in
`.wrangler/state/`; polling offset in `.local-state/`.

## Limitations vs Cloudflare deployment

- Runs only while this VM is up; no public URL (Mini App / public API /
  Telegram webhook mode need Cloudflare or another public host).
- Polling mode instead of webhook (webhook intentionally deleted).
- Health checks from this VM go through the egress CONNECT tunnel: ports
  other than 443/8080 often time out, so some healthy proxies fail local
  checks and are quarantined; source-verified freshness still gates delivery.
  On Cloudflare, Workers sockets check directly.
- Local D1 is a single SQLite file; large source ingests are row-by-row and
  can take minutes per cycle.

## Next user action

Open @LiloProxyBot in Telegram, send `/start`, then `/mtproto`.

## وضعیت: منتقل‌شده به Cloudflare (2026-12-18)
ربات حالا روی Cloudflare Workers اجرا می‌شود: https://lilo-proxy-bot.liloproxy.workers.dev
سرویس‌های محلی متوقف و disable شده‌اند. برای rollback: deleteWebhook سپس
`systemctl enable --now lilo-proxy-worker lilo-proxy-polling lilo-proxy-cron`.
جزئیات: DEPLOY_CLOUDFLARE.md
