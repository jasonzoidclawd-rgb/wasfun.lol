#!/usr/bin/env bash
# One-time setup of the wasfun.lol web server on an Oracle Cloud Always Free
# Ampere (ARM) VM running Ubuntu 24.04. Safe to re-run.
#
#   sudo bash setup-vm.sh                        install / update everything
#   sudo bash setup-vm.sh --import-env FILE      install FILE (from `vercel env pull`)
#                                                as /etc/wasfun/web.env, then delete FILE
#
# What it sets up (docs/operations/oracle-cloud.md has the why):
#   /srv/wasfun/repo.git     bare clone of the private repo, read with a
#                            read-only GitHub deploy key
#   /srv/wasfun/releases/    one directory per build; /srv/wasfun/current -> live one
#   /etc/wasfun/web.env      the app's environment (copied from Vercel Production)
#   /etc/wasfun/deploy.env   Cloudflare zone id + cache-purge token
#   wasfun-web.service       next start on 127.0.0.1:3000
#   wasfun-deploy.timer      pulls main every 5 minutes and deploys web changes
#   cloudflared              installed here; connected with the token from the
#                            Cloudflare dashboard (`cloudflared service install ...`)
set -euo pipefail

REPO_SSH=git@github.com:jasonzoidclawd-rgb/wasfun.lol.git
NODE_MAJOR=22
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=/srv/wasfun
ETC=/etc/wasfun
APP_USER=wasfun
# GitHub's published SSH host key (docs.github.com "GitHub's SSH key fingerprints").
GITHUB_HOST_KEY='github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'

say() { printf '\n==> %s\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "Run with sudo: sudo bash $0 $*" >&2
  exit 1
fi

import_env() {
  local src=$1
  [ -f "$src" ] || { echo "No such file: $src" >&2; exit 1; }
  install -d -m 0750 -o root -g "$APP_USER" "$ETC"
  # Drop comments and Vercel's own system variables (VERCEL=1 would switch on
  # Vercel-only scripts); keep everything else exactly as Vercel wrote it.
  # Also drop Vercel's "[SENSITIVE]" placeholders and empty KEY="" values: they
  # would be baked into NEXT_PUBLIC_* at build time and "" counts as set.
  local placeholder='^[A-Za-z0-9_]+=("\[SENSITIVE\]"|\[SENSITIVE\]|"")?$'
  local dropped
  dropped=$(grep -E "$placeholder" "$src" | sed -E 's/=.*//' | sort -u || true)
  grep -Ev '^\s*(#|$)|^(NEXT_PUBLIC_)?VERCEL(_[A-Z0-9_]*)?=|^(TURBO|NX)_[A-Z0-9_]*=' "$src" | grep -Ev "$placeholder" > "$ETC/web.env.new" || true
  install -m 0640 -o root -g "$APP_USER" "$ETC/web.env.new" "$ETC/web.env"
  rm -f "$ETC/web.env.new"
  shred -u "$src" 2>/dev/null || rm -f "$src"
  say "Installed $ETC/web.env with $(grep -c '=' "$ETC/web.env") variables:"
  sed -E 's/=.*//' "$ETC/web.env" | sort | sed 's/^/    /'
  if [ -n "$dropped" ]; then
    say "Dropped (Vercel does not export 'Sensitive' variables, and cannot reveal them):"
    echo "$dropped" | sed 's/^/    /'
    echo "Add these by hand: sudo nano $ETC/web.env"
    echo "The values come from where they were made (Supabase, Google Cloud, Cloudflare R2), not from Vercel."
  fi
  if systemctl is-active --quiet wasfun-web.service; then
    systemctl restart wasfun-web.service
  fi
  echo
  echo "NEXT_PUBLIC_* values are baked in at build time; rebuild with them:"
  echo "    sudo touch $ROOT/state/force && sudo systemctl start --no-block wasfun-deploy.service"
}

if [ "${1:-}" = "--import-env" ]; then
  import_env "${2:?usage: --import-env FILE}"
  exit 0
fi

[ "$(uname -m)" = "aarch64" ] || echo "WARNING: expected an Ampere (aarch64) VM, got $(uname -m)."

say "Packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q git curl ca-certificates xz-utils jq

say "Swap (4 GB, so a build cannot run the 12 GB VM out of memory)"
if ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "Node.js $NODE_MAJOR (official build, checksum verified)"
if ! /usr/local/bin/node --version 2>/dev/null | grep -q "^v$NODE_MAJOR\."; then
  tmp=$(mktemp -d)
  base="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  tarball=$(grep -oE "node-v[0-9.]+-linux-arm64\.tar\.xz" "$tmp/SHASUMS256.txt" | head -1)
  curl -fsSL "$base/$tarball" -o "$tmp/$tarball"
  (cd "$tmp" && grep " $tarball\$" SHASUMS256.txt | sha256sum -c -)
  tar -xJf "$tmp/$tarball" -C /usr/local --strip-components=1 --no-same-owner
  rm -rf "$tmp"
fi
/usr/local/bin/node --version

say "User $APP_USER and directories"
id "$APP_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$APP_USER"
install -d -o "$APP_USER" -g "$APP_USER" "$ROOT" "$ROOT/releases" "$ROOT/state" "$ROOT/shared" "$ROOT/shared/images-cache"
install -d -m 0750 -o root -g "$APP_USER" "$ETC"
[ -f "$ETC/web.env" ] || install -m 0640 -o root -g "$APP_USER" /dev/null "$ETC/web.env"
if [ ! -f "$ETC/deploy.env" ]; then
  cat > "$ETC/deploy.env" <<'EOF'
# Cloudflare cache purge after each deploy (docs/operations/oracle-cloud.md).
# CF_ZONE_ID: Cloudflare -> wasfun.lol -> Overview -> API -> Zone ID
# CF_API_TOKEN: a token with only "Zone - Cache Purge - Purge" on wasfun.lol
CF_ZONE_ID=
CF_API_TOKEN=
EOF
  chown root:"$APP_USER" "$ETC/deploy.env"; chmod 0640 "$ETC/deploy.env"
fi

say "Read-only GitHub deploy key for $APP_USER"
home=$(getent passwd "$APP_USER" | cut -d: -f6)
install -d -m 0700 -o "$APP_USER" -g "$APP_USER" "$home/.ssh"
if [ ! -f "$home/.ssh/id_ed25519" ]; then
  sudo -u "$APP_USER" ssh-keygen -q -t ed25519 -N '' -C "wasfun-oracle-deploy" -f "$home/.ssh/id_ed25519"
fi
grep -qF "$GITHUB_HOST_KEY" "$home/.ssh/known_hosts" 2>/dev/null || echo "$GITHUB_HOST_KEY" >> "$home/.ssh/known_hosts"
chown "$APP_USER:$APP_USER" "$home/.ssh/known_hosts"

say "Services"
install -m 0644 "$HERE/wasfun-web.service" /etc/systemd/system/wasfun-web.service
install -m 0644 "$HERE/wasfun-deploy.service" /etc/systemd/system/wasfun-deploy.service
install -m 0644 "$HERE/wasfun-deploy.timer" /etc/systemd/system/wasfun-deploy.timer
install -m 0755 "$HERE/wasfun-deploy" /usr/local/bin/wasfun-deploy
cat > /etc/sudoers.d/wasfun-deploy <<EOF
$APP_USER ALL=(root) NOPASSWD: /usr/bin/systemctl restart wasfun-web.service
EOF
chmod 0440 /etc/sudoers.d/wasfun-deploy
visudo -cf /etc/sudoers.d/wasfun-deploy >/dev/null
systemctl daemon-reload
systemctl enable wasfun-web.service >/dev/null

say "cloudflared (Cloudflare's package repository)"
if ! command -v cloudflared >/dev/null; then
  install -d -m 0755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
  echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
    > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -q && apt-get install -y -q cloudflared
fi
cloudflared --version

say "Repository"
if [ ! -d "$ROOT/repo.git" ]; then
  if sudo -u "$APP_USER" git ls-remote "$REPO_SSH" HEAD >/dev/null 2>&1; then
    sudo -u "$APP_USER" git clone --bare --quiet "$REPO_SSH" "$ROOT/repo.git"
    sudo -u "$APP_USER" git --git-dir="$ROOT/repo.git" config remote.origin.fetch '+refs/heads/main:refs/heads/main'
  else
    cat <<EOF

GitHub does not accept this server's key yet. Add it as a READ-ONLY deploy key:
  GitHub -> jasonzoidclawd-rgb/wasfun.lol -> Settings -> Deploy keys -> Add deploy key
  Title: oracle-vm    (leave "Allow write access" OFF)
  Key:

$(cat "$home/.ssh/id_ed25519.pub")

Then run this script again.
EOF
    exit 0
  fi
fi

systemctl enable --now wasfun-deploy.timer >/dev/null

say "Done. Status:"
[ -s "$ETC/web.env" ] || echo "  - $ETC/web.env is EMPTY: import Vercel's variables (--import-env) before the first build."
grep -q '^CF_API_TOKEN=.\+' "$ETC/deploy.env" || echo "  - $ETC/deploy.env has no Cloudflare token yet (deploys cannot purge the cache)."
systemctl is-active --quiet cloudflared || echo "  - cloudflared is not connected: paste the 'sudo cloudflared service install ...' line from the Cloudflare dashboard."
echo "  - First build: sudo systemctl start --no-block wasfun-deploy.service ; watch: journalctl -fu wasfun-deploy.service"
echo "  - Serving: $(cat "$ROOT/state/last-result" 2>/dev/null || echo 'nothing yet')"
