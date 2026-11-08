#!/usr/bin/env bash
# Started by launchd (lol.wasfun.web): serves /opt/wasfun/current with
# `next start` on 127.0.0.1 only. Cloudflare Tunnel is the one way in.
# launchd restarts it whenever it exits, which is also how deploy.sh switches
# releases (it stops this process; launchd starts it on the new release).
set -euo pipefail
ROOT=/opt/wasfun
. "$ROOT/bin/env.sh"
load_env_file /etc/wasfun/web.env
# Vercel's own variables must not reach a self-hosted server.
unset VERCEL VERCEL_ENV VERCEL_URL NEXT_PUBLIC_VERCEL_ENV NEXT_PUBLIC_VERCEL_URL || true
export NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# Only Cloudflare can reach the app, so its client-address header is trustworthy.
export WASFUN_CLIENT_IP_HEADER=cf-connecting-ip
if [ ! -e "$ROOT/current/node_modules/next/dist/bin/next" ]; then
  echo "$(date -u +%FT%TZ) nothing deployed yet; waiting" >&2
  sleep 60
  exit 1
fi
cd "$ROOT/current"
# deploy.sh stops this pid to switch releases (exec keeps the pid).
echo $$ > "$ROOT/state/web.pid"
# -H localhost, not 127.0.0.1: with -H 127.0.0.1 Next.js treats the i18n
# middleware's rewrite (to http://localhost:PORT/en) as external and proxies
# it, so every English page 307s to itself. ipv4first keeps the bind on
# 127.0.0.1 (plain "localhost" would be ::1, which the tunnel does not use).
exec "$ROOT/node/bin/node" --dns-result-order=ipv4first "$ROOT/current/node_modules/next/dist/bin/next" start -H localhost -p "${WASFUN_PORT:-3300}"
