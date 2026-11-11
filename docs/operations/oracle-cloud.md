# Self-hosting on Oracle Cloud (leaving Vercel Hobby)

> Status: **DRAFT / FUTURE PLAN** (2026-11-02; fallback only, the Oracle VM was
> never created: see `docs/operations/mac-mini-hosting.md`). Verify against
> `deploy/oracle/` before acting. Owner steps in Traditional Chinese:
> `docs/operations/oracle-cloud-setup.zh-TW.md`.

## Why

Vercel Hobby paused the project on 2026-11-02 (Fluid Active CPU 11h47m of 4h,
ISR writes 725K of 200K, deployment storage 474 GB of 10 GB). The one-time
courtesy unblock (3x limits for 30 days) is spent; the owner will not pay for
Pro. Hobby is also non-commercial, so ads cannot run there. Target: $0 a
month.

## Shape

```
visitor ──HTTPS──> Cloudflare (free: DNS, CDN cache, TLS)
                      │  Cloudflare Tunnel (outbound from the VM; no open web port)
                      ▼
Oracle Always Free VM (Ampere A1, Ubuntu 24.04, aarch64)
  cloudflared ──> 127.0.0.1:3000  wasfun-web.service   (next start, /srv/wasfun/current)
                                  wasfun-deploy.timer  (every 5 min: pull main, build, switch)
```

| Choice | Picked | Over | Why |
| --- | --- | --- | --- |
| Runtime | `next start` under systemd | Docker | One app on one VM; Docker adds a layer and no isolation we need. |
| Front door | Cloudflare Tunnel | nginx / Caddy on 80/443 | No inbound web port, no certificates to renew, origin IP hidden, and only Cloudflare can reach the app, so `cf-connecting-ip` is trustworthy. |
| Deploy | VM pulls `main` every 5 min | Mac mini runner pushes over SSH | Deploys keep working when the Mac sleeps or its queue is long; no SSH key in GitHub; a read-only deploy key is the only credential. |
| Build | On the VM | Build on the Mac, ship output | `node_modules` has native Linux arm64 parts (sharp); building where it runs avoids cross-platform packaging. Revisit if a build takes over 45 min. |

Oracle's Always Free Ampere allowance was reported cut from 4 OCPU / 24 GB to
**2 OCPU / 12 GB** in June 2026 (InfoQ, Linuxiac); size the VM to whatever the
console marks "Always Free-eligible".

## What changed in the app

- `src/app/[locale]/layout.tsx`, `AnalyticsRuntime.tsx`: Vercel Web Analytics
  and Speed Insights mount only when the build ran on Vercel (`VERCEL=1`).
  Elsewhere their `/_vercel/*` endpoints do not exist. Clarity is unaffected.
- `src/lib/api/rate-limit.ts`: `WASFUN_CLIENT_IP_HEADER` names the one header
  to trust for the client address (`cf-connecting-ip`, set in
  `wasfun-web.service`). Unset on Vercel, so Vercel behaviour is unchanged.

Vercel crons: none exist (no `vercel.json`); every schedule is a GitHub
Actions workflow on the Mac mini and is unaffected. Supabase, R2, Google
sign-in and the domain stay the same.

## Deploy contract (`deploy/oracle/deploy.sh`)

- Builds only when `main` changed a web path: `src public messages data/internal
  package.json package-lock.json next.config.ts tsconfig.json .env.production`,
  the deploy script itself and the two prebuild scripts. This copies the Ignored Build Step that lives in the
  Vercel dashboard (not in the repo).
- Builds into `/srv/wasfun/releases/<UTC time>-<sha>` at low CPU and IO
  priority while the old release serves; boots it on port 3001 and requires
  200 from `/en /zh-TW /de /en/champions /en/augments /en/tier-list /api/v1
  /robots.txt /sitemap.xml`; then switches `/srv/wasfun/current` and restarts.
  If the new release does not answer on 3000 it switches back by itself.
- Empties the Cloudflare cache after each switch (Next.js marks static pages
  cacheable for up to a year).
- A failed build is not retried for the same commit. Keeps 3 releases.
- `https://wasfun.lol/.well-known/wasfun-release.txt` shows the serving
  commit (Vercel answers 404, which also tells you which host is serving).
- Logs: `journalctl -u wasfun-deploy -n 50`, `/srv/wasfun/state/last-result`,
  `/srv/wasfun/state/build.log`.

Force a rebuild of the same commit (after changing `/etc/wasfun/web.env`;
`NEXT_PUBLIC_*` values are baked in at build time):

```bash
sudo touch /srv/wasfun/state/force && sudo systemctl start --no-block wasfun-deploy.service
```

## Cloudflare settings

- SSL/TLS mode **Full (strict)**.
- Cache Rule "wasfun pages": expression
  `(http.request.method eq "GET" and not http.request.uri.query contains "_rsc" and not any(http.request.headers["rsc"][*] eq "1") and not any(http.request.headers["next-router-prefetch"][*] eq "1") and (http.request.uri.path in {"/zh-TW" "/zh-CN" "/ja" "/ko" "/es" "/pt-BR" "/de" "/fr" "/ru" "/vi" "/tr" "/pl"} or starts_with(http.request.uri.path, "/zh-TW/") or starts_with(http.request.uri.path, "/zh-CN/") or starts_with(http.request.uri.path, "/ja/") or starts_with(http.request.uri.path, "/ko/") or starts_with(http.request.uri.path, "/es/") or starts_with(http.request.uri.path, "/pt-BR/") or starts_with(http.request.uri.path, "/de/") or starts_with(http.request.uri.path, "/fr/") or starts_with(http.request.uri.path, "/ru/") or starts_with(http.request.uri.path, "/vi/") or starts_with(http.request.uri.path, "/tr/") or starts_with(http.request.uri.path, "/pl/")))`
  → Eligible for cache; Edge TTL "Use cache-control header if present, bypass
  cache if not"; Browser TTL "Respect origin". Dynamic and signed-in pages
  answer `private, no-store`, so they are never stored. RSC payloads
  (`?_rsc=` or an `RSC: 1` / `Next-Router-Prefetch: 1` request header) are
  left to the origin because Cloudflare ignores `Vary`. The header clauses are
  required: on 2026-11-11 the rule without them stored an RSC response for `/`
  (a client navigation followed the `/en` → `/` redirect with `RSC: 1` and no
  `_rsc` query), and every visitor got the raw flight payload until the rule
  was disabled and the cache purged. After enabling, check that
  `curl -s -o /dev/null -w '%{content_type}\n' https://wasfun.lol/` prints
  `text/html`.
  Only locale-prefixed paths are cached. Unprefixed English paths (`/`,
  `/augments`, ...) go to the origin, because next-intl redirects them by the
  `NEXT_LOCALE` cookie or `Accept-Language` (verified 2026-11-11: a zh-TW
  browser gets 307 → `/zh-TW/...`); a cached English 200 would skip that
  redirect. Non-default locales must match `src/i18n/locales.json`.
- **Bot Fight Mode off.** On the free plan it cannot exempt `/api/`, and it
  would challenge the overlay (not a browser). This replaces Vercel's
  "Overlay API" firewall bypass.
- API token with only Zone → Cache Purge → Purge on wasfun.lol, in
  `/etc/wasfun/deploy.env` with the zone id.

## Cut-over and rollback

1. Move DNS from Porkbun to Cloudflare with apex and `www` still pointing at
   Vercel, **DNS only** (grey cloud). Nothing changes for visitors. Turn
   DNSSEC off at Porkbun first.
2. Tunnel route `oci.wasfun.lol` → `http://localhost:3000`; test there.
3. Cut: delete the apex and `www` Vercel records, add tunnel routes for
   `wasfun.lol` and `www.wasfun.lol`. Check `/.well-known/wasfun-release.txt`,
   Google sign-in, the overlay sign-in and a telemetry upload.
4. Avoid 2026-11-04 00:00Z → 2026-11-06 00:00Z (patch 26.22 release days).

Rollback, one release: `sudo -u wasfun bash /srv/wasfun/current/deploy/oracle/rollback.sh`
(stops auto-deploy until `/srv/wasfun/state/hold` is deleted or a forced
deploy succeeds).

Rollback to Vercel (while Vercel is not paused): in Cloudflare DNS remove the
tunnel routes for `wasfun.lol` / `www`, add `A @ 76.76.21.21` and
`CNAME www cname.vercel-dns.com`, DNS only. Keep the Vercel project and its
Git connection until the VM has run a week cleanly, then disconnect Git in
Vercel so its builds stop.

## Not done here

- Visitor counts after Vercel Analytics: Cloudflare Web Analytics (free,
  cookieless) can be switched on for the proxied site without code.
- If the first build on 2 OCPU is too slow, prerender fewer locales on the VM
  (on-demand rendering costs nothing there) or build on the Mac.
