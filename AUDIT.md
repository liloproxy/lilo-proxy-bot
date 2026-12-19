# Expert audit — @LiloProxyBot (2026-12-19)

Scope: correctness/UX, cooldown/abuse, security, data quality, reliability/ops,
privacy/legal, tests. Method: full source review (Worker, relay/polling bridge,
cron, migrations), live DB snapshot, parser probes, regression tests.
No direct shell connections to proxy IPs were made; health checks run only
through the localhost relay/Worker.

## Critical — fixed
1. **QR secret leak**: WireGuard private keys / V2Ray credentials were sent to
   a third-party QR API in the URL. Removed; replaced with Telegram
   `copy_text` buttons. QR returns only if generated locally.
2. **Inline cooldown bypass + public secret exposure**: inline queries handed
   out 5 MTProto links with no cooldown, visible to the whole chat. Inline now
   only deep-links to the private bot chat.
3. **Copy/favorite/report enumeration**: any user could copy/favorite/report
   any proxy/config by guessing IDs; reporting a nonexistent ID granted a
   free replacement (repeatable cooldown bypass). All three now require the
   item to have been delivered to that user; replacement is once per item and
   only after a confirmed-dead recheck.
4. **Non-atomic cooldown**: parallel commands/callbacks both passed the check.
   Delivery now atomically claims the slot (`claim_token/claim_until`,
   migration 0006); failed/empty deliveries release it, send failures refund.
5. **Unauthenticated localhost relay**: any local process could send as the
   bot, fetch arbitrary URLs (SSRF) or probe arbitrary hosts. Relay now
   requires a shared secret, validates public HTTPS targets, refuses private/
   reserved hosts, caps bodies, and does not follow redirects blindly
   (Worker re-validates every hop).
6. **OpenVPN/WireGuard config injection**: sanitizer was a denylist. OpenVPN
   is now allowlist-based (no scripts/plugins/management/file paths/routes);
   WireGuard keys/IP/DNS/MTU/AllowedIPs are validated (no PostUp-style fields
   can be smuggled). Credentialed `ssh://` configs are rejected.

## High — fixed
- Relay health checks fabricated `verified` for any open TCP port and bypassed
  source-freshness gates; MTProto is now labeled `tcp-reachable`, TLS-port
  configs require a real TLS handshake, UDP/source-only checks are recorded
  as `source_verified`, never `verified`.
- Report instantly quarantined source-verified-only types and recheck then
  always failed. Reports no longer pre-quarantine; recheck decides.
  Infrastructure/egress failures are `unknown` and never penalize a proxy.
- Subscriptions (`/clash`, `/singbox`, `/sub64`) included untested configs,
  produced invalid Clash/sing-box files, and crashed on non-Latin1 names.
  Now health-gated, atomically claimed, and generated with real
  uuid/password/cipher/TLS/Reality fields; UTF-8-safe base64.
- 304 (unchanged) sources let their pool expire/collapse; rows are now
  freshness-touched on 304. Re-ingest no longer resurrects dead/quarantined
  rows as healthy, merges `source_ids` corroboration, and counts
  inserted vs updated honestly. Large feeds rotate daily instead of always
  ingesting the head.
- Callbacks/inline had no rate limit; group chats could receive secrets and
  the bot answered other bots' commands. All entry points are rate-limited;
  delivery is private-chat only.
- Source fetch followed redirects to private hosts and checked size after
  full download. Redirects are manual + re-validated, size is byte-capped in
  relay and Worker, admin-added sources are format/URL validated.
- Private/reserved host bypasses (`0177.0.0.1`, TEST-NET, CGNAT, `.internal`)
  closed. Country names normalize to ISO-2 (`GERMANY` dead button fixed).
- `txt_force` relabeled MTProto lines as HTTPS; generic-JSON null items
  crashed a whole source; MTProto without secret was accepted; VPNGate CSV
  quoted fields broke parsing; legacy `ss://`, bad fragment escapes and
  `naive+https://` were mishandled. All fixed with regression tests.

## Medium — fixed
- Telegram client: timeouts, 429 `retry_after` + 5xx retry, permanent-error
  no-retry, text/caption/button validation, document filename sanitization.
- HTML chunking split tags/entities mid-message (`/sources`, favorites,
  history); now line-boundary chunking, buttons only on last chunk, full
  (untruncated) config URIs, flag/ASN on cards, honest deliverable-now stats.
- Menu/help correctness: SOCKS4/HTTPS/Clash/sing-box buttons, true `/newest`,
  `/find` actually delivers with country+port, countries list only
  deliverable pools, notify toggle/status, honest `/lang` (preference saved;
  core cards remain Persian), guide validation, stale admin button message.
- Favorites/history: toggle unfavorite, ownership-checked, capped, stale
  health labeled. Sources paginated. Broadcast pages through all users.
  Ban cannot target self/owner; cooldown setting capped; CSV formula-injection
  escaped.
- Cron: overlap lock, retention pruning (checks/logs 30d, deliveries/reports
  90d, audit 180d, dead rows 7d), disabled-source-only rows deactivated,
  notify marks sent only on success and skips banned users, owner alerts
  HTML-escaped, health batches 60+60 with higher concurrency.
- Polling bridge: poison update dead-letters after 20 attempts instead of
  blocking forever; logs no longer contain usernames/message text; exact
  recv loops for SOCKS; CONNECT leftover bytes preserved.
- Backup: largest DB chosen, integrity-checked, chmod 600, fails loudly.
  `bot-setup.py` no longer registers monetization-era commands.
  Local cron runs on a fixed cadence (no drift).
- Privacy: `/delete_my_data` with confirmation (anonymized ban tombstone
  retained), role revocation when IDs leave OWNER_IDS/ADMIN_IDS, legacy
  commerce/tool tables dropped (migration 0006), audit details truncated.
- DB indexes for deliverable/country/checked queries and delivery ownership.

## Remaining limitations (honest)
- Health throughput (120 checks/5 min) still cannot re-verify the whole
  ~25k pool inside 48h; delivery therefore relies on fresh source
  verification + recheck-on-delivery for top candidates. Egress-tunnel
  checks to non-443 ports often fail from this VM and are treated as
  `unknown`, so some pools stay source-verified rather than self-verified.
- Country data is source-provided (no GeoIP); most txt-feed proxies have no
  country, so `/country` coverage is partial. V2Ray country from flag emoji
  in names is marketing data, not geolocation.
- WEB proxy (5 feeds, small healthy pool), WireGuard (2 feeds) and
  VPNGate-derived SSTP/L2TP/SoftEther (one dataset, 4 endpoints) remain
  source-scarce; SSH has no safe public feed and is not offered.
- Plain MTProto cannot be fully probed without obfuscated2 crypto; it is
  TCP + fresh source verification and labeled as such. UDP protocols are
  silent; source-verified only, labeled as such.
- `/lang` saves preference but full English UI is not implemented.
- Runs on the local VM (polling + relay), not Cloudflare; if the VM or its
  egress proxy is down, the bot is down. Egress env must be present after
  reboot (systemd `PassEnvironment`).
- Multi-account cooldown evasion cannot be prevented by design (free bot);
  per-account atomic cooldown + rate limits bound the abuse.
- Token was pasted in chat by the owner earlier; rotation is recommended
  (coordinated, since rotation breaks the running bot until updated).

## Verification
- `npm run check`: typecheck clean; test suite expanded with
  `tests/audit.test.ts` regression tests.
- Migration 0006 applied to local D1 after a verified backup.
- Services restarted once at the end; `/health`, counts and a cron cycle
  verified (see final report).

## Role-based QA (2026-12-19, user + owner/admin passes)

### As a normal user — found & fixed
- 20-row main menu overwhelmed mobile: compact sectioned menu
  (Telegram / VPN / V2Ray / general / more), all categories still reachable,
  direct commands unchanged. Duplicate country buttons removed.
- Welcome/help/inline hardcoded "30 minutes" even after `/setcooldown`;
  now dynamic. Onboarding now says MTProto for Telegram-only vs
  V2Ray/WireGuard for the whole device.
- `/lang` was a dead preference: menus/welcome/help now actually switch
  fa/en (delivery cards remain Persian — stated honestly).
- Guides for SOCKS4/HTTP/HTTPS returned "invalid platform"; all
  protocol×platform guides now have real content + Persian platform names.
- Notify button always turned ON (no toggle); country button was a
  type-a-command dead end; sources had no pagination buttons. All fixed.
- Delivery: safety warning was a second message (merged into card);
  copy button for file/credential configs dumped config text or host only
  (now copy-server / re-send file); WireGuard peer-key-unknown configs now
  warn; health method shown in Persian; guide button on every delivery;
  empty/cooldown errors offer retry + notify + cooldown buttons.
- Favorites/history mixed unsorted, no actions, stale items unmarked:
  now combined newest-first with copy/report/unfavorite buttons and
  inactive marking. Stats mislabeled active as healthy: config "healthy"
  now requires freshness; labels say active vs fresh-healthy.
- `/find` silently ignored bad country/port and rejected aliases
  (shadowsocks/v2ray); `/country` silently treated bad kinds as filters.
  Both validate with examples now. Subscription caption counted rows, not
  converted outbounds; fixed. `/delete_my_data` text now admits the
  anonymized ban/cooldown tombstone. Banned users can complete data
  deletion; group callbacks restricted to public info (help/guide/safety);
  inline uses switch-to-PM instead of posting an article into the chat;
  plain-text messages no longer resend the full welcome every time.

### As owner/admin — found & fixed
- `/admin` was a text list: now a button panel with users/banned,
  24h deliveries, deliverable pool, fresh-healthy configs, failing
  sources, cooldown and maintenance state.
- Dangerous actions had no confirmation: broadcast (now preview +
  confirm/cancel, sent/failed report), refresh-all, ban, source-disable
  and maintenance-on all confirm first. `/ban`/`/unban` of a nonexistent
  user falsely claimed success; now verified, owner cannot be banned,
  banned user is notified. `/sourceadd` silently overwrote an existing
  source name and accepted any protocol; now guarded + validated.
  `/setcooldown` accepted fractions; now integer 0–1440 with old→new.
- Missing essentials implemented: `/user <id|@username>` lookup,
  `/deliveries` recent + 24h count, `/sourcehealth` + `/allsources`
  dashboard (incl. disabled/failing/last error), `/import` manual
  proxy/config import with immediate health check, `/maintenance on|off`
  (blocks normal deliveries, owner bypass, no cooldown consumed),
  `/exportdeliveries` aggregate CSV (no user IDs). Audit log now shows
  actor + pagination and records refresh/healthcheck/export/broadcast/
  maintenance/import actions. Health-check feedback separates unknown
  (infrastructure) from down. Owner alerts use deliverable (not active)
  pool and only mark the hour bucket when an alert actually sent.
- Permission boundary regression-tested: non-owner admin cannot
  broadcast/ban/refresh/setcooldown/maintenance/source-manage via
  commands or callbacks (a callback regex bug here was caught by the new
  test and fixed).

### Remaining (honest)
- English UI covers menus/welcome/help; delivery cards/admin stay Persian.
- No announcement pin (private chats cannot pin for users); broadcast
  preview/confirm is the announcement path. Country-specific new-config
  alerts are not implemented (notify = cooldown end only, now labeled).
- Previous limitations above still apply (health throughput, GeoIP,
  source scarcity, local VM vs Cloudflare, multi-account evasion).

## Phases 1–3 implementation notes (2026-12-19)
Feedback is delivery-scoped and once-only; subscription tokens are stored
hashed, shown once, revocable, rate-limited per cooldown; Mini App initData
is HMAC-validated server-side with auth_date freshness; referral rewards
require the invitee's first delivery and only brand-new users can be
attributed; discovered sources stay pending until owner approval and enter
at low trust; alerts are opt-in and capped at 1/user/day; GeoIP uses one
cached batch request per cron cycle. Remaining: channel must be created by
Lilo (bot added as admin, then /setchannel); multi-region health checks are
labeled by origin rather than truly multi-region on the free plan.
