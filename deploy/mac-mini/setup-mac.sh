#!/usr/bin/env bash
# One-time setup of the wasfun.lol web server on the Mac mini (macOS, Apple
# silicon). Safe to re-run. From a checkout of main:
#
#   sudo bash deploy/mac-mini/setup-mac.sh                     install / update everything
#   sudo bash deploy/mac-mini/setup-mac.sh --import-env FILE   install FILE (from `vercel env pull`)
#                                                              as /etc/wasfun/web.env, then delete FILE
#   sudo bash deploy/mac-mini/setup-mac.sh --fill-missing      ask again for production secrets still missing
#   sudo bash deploy/mac-mini/setup-mac.sh --uninstall         stop and remove the services (keeps /opt/wasfun)
#
# What it sets up (docs/operations/mac-mini-hosting.md has the why):
#   _wasfun                  hidden service user; the web server and builds run as it
#   /opt/wasfun/node         Node.js 22 (official build, checksum verified)
#   /opt/wasfun/repo.git     bare clone of the private repo, read with a read-only deploy key
#   /opt/wasfun/releases/    one directory per build; /opt/wasfun/current -> live one
#   /etc/wasfun/web.env      the app's environment (copied from Vercel Production)
#   /etc/wasfun/deploy.env   Cloudflare zone id + cache-purge token
#   lol.wasfun.web           launchd daemon: next start on 127.0.0.1:3300
#   lol.wasfun.deploy        launchd daemon: every 5 min pull main, build, switch
#   power settings           never sleep; start again after a power cut
#   cloudflared              installed with Homebrew; connected with the token from
#                            the Cloudflare dashboard (`sudo cloudflared service install ...`)
set -euo pipefail

REPO_SSH=git@github.com:jasonzoidclawd-rgb/wasfun.lol.git
NODE_MAJOR=22
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=/opt/wasfun
ETC=/etc/wasfun
APP_USER=_wasfun
DAEMONS=(lol.wasfun.web lol.wasfun.deploy)
# GitHub's published SSH host key (docs.github.com "GitHub's SSH key fingerprints").
GITHUB_HOST_KEY='github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'
KEY=$ROOT/home/.ssh/id_ed25519
SSH_CMD="ssh -i $KEY -o IdentitiesOnly=yes -o UserKnownHostsFile=$ROOT/home/.ssh/known_hosts"

say() { printf '\n==> %s\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "Run with sudo: sudo bash $0 $*" >&2
  exit 1
fi
# Everything below runs `sudo -u _wasfun ...`, which inherits this directory.
# Run from the owner's home folder, _wasfun cannot read it and git dies with
# "Unable to read current working directory".
cd /
[ "$(uname -s)" = "Darwin" ] || { echo "This script is for macOS; the Linux version is deploy/oracle/setup-vm.sh." >&2; exit 1; }

as_app() { sudo -u "$APP_USER" -H "$@"; }

# Production values Vercel marks "Sensitive" cannot be pulled: `vercel env pull`
# writes KEY="[SENSITIVE]" for them (older CLIs wrote KEY=""), and the dashboard
# cannot show them either, so they must come from where they were made. Neither
# a placeholder nor an empty KEY="" may reach the app: `[SENSITIVE]` would be
# baked into NEXT_PUBLIC_* values at build time, and code such as
# `process.env.NEXT_PUBLIC_SITE_URL ?? default` treats "" as set.
# No empty alternative like `|)`: macOS grep -E rejects it ("empty (sub)expression").
PLACEHOLDER='^[A-Za-z0-9_]+=("\[SENSITIVE\]"|\[SENSITIVE\]|"")?$'

# KEY|where to find it
NEEDED=(
  "SUPABASE_SERVICE_ROLE_KEY|Supabase -> project krmyzbcoifdpgrszcfun -> Project Settings -> API Keys -> server-only secret key (or legacy service_role)"
  "NEXT_PUBLIC_GOOGLE_CLIENT_ID|Google Cloud Console -> APIs & Services -> Credentials -> OAuth 2.0 Client IDs (ends in .apps.googleusercontent.com); also in Supabase -> Authentication -> Providers -> Google"
  "R2_ACCOUNT_ID|Cloudflare -> R2 -> Overview, right side: Account ID"
  "R2_BUCKET|Cloudflare -> R2 -> the bucket's name"
  "R2_ACCESS_KEY_ID|the R2 API token you made today (or R2 -> Manage API tokens -> Create, Object Read & Write on that bucket)"
  "R2_SECRET_ACCESS_KEY|shown once next to the Access Key ID when the R2 token was created"
)
# Public twins the Supabase integration exports unmarked: KEY=SOURCE.
TWINS=(NEXT_PUBLIC_SUPABASE_URL=SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY=SUPABASE_ANON_KEY)

env_value() { grep -E "^$1=" "$ETC/web.env" 2>/dev/null | tail -1 | sed -E "s/^$1=//; s/^\"(.*)\"\$/\1/"; }
env_set() {
  local key=$1 val=$2 tmp
  tmp=$(mktemp "$ETC/web.env.XXXXXX")
  grep -Ev "^$key=" "$ETC/web.env" > "$tmp" || true
  printf '%s=%s\n' "$key" "$val" >> "$tmp"
  chown root:"$APP_USER" "$tmp"; chmod 0640 "$tmp"
  mv "$tmp" "$ETC/web.env"
}

# Remove placeholder/empty values from web.env, then copy the public twins.
clean_env() {
  local tmp removed key val pair
  [ -f "$ETC/web.env" ] || return 0
  removed=$(grep -E "$PLACEHOLDER" "$ETC/web.env" | sed -E 's/=.*//' | sort || true)
  if [ -n "$removed" ]; then
    tmp=$(mktemp "$ETC/web.env.XXXXXX")
    grep -Ev "$PLACEHOLDER" "$ETC/web.env" > "$tmp" || true
    chown root:"$APP_USER" "$tmp"; chmod 0640 "$tmp"
    mv "$tmp" "$ETC/web.env"
    say "Removed $(echo "$removed" | wc -l | tr -d ' ') values Vercel would not give out (placeholders); the ones the app needs are asked below:"
    echo "$removed" | sed 's/^/    /'
  fi
  for pair in "${TWINS[@]}"; do
    key=${pair%%=*}
    if [ -z "$(env_value "$key")" ]; then
      val=$(env_value "${pair#*=}")
      if [ -n "$val" ]; then env_set "$key" "$val"; echo "  $key copied from ${pair#*=}"; fi
    fi
  done
}

# Starts a build only if the services exist; says so plainly when they do not.
start_build() {
  if [ -d "$ROOT/repo.git" ] && launchctl print system/lol.wasfun.deploy >/dev/null 2>&1; then
    touch "$ROOT/state/force" && chown "$APP_USER" "$ROOT/state/force" || true
    launchctl kickstart -k system/lol.wasfun.web 2>/dev/null || true
    launchctl kickstart system/lol.wasfun.deploy 2>/dev/null || true
    echo
    echo "A build with these values has started. Watch it: tail -f $ROOT/log/deploy.log"
  else
    echo
    echo "NOT building yet: the repository is not cloned (GitHub does not have this Mac's deploy key)."
    echo "Add the key, then run: sudo bash <this script>   (no arguments). It finishes the install and builds."
  fi
}

fill_missing() {
  local entry key hint val asked=false
  for entry in "${NEEDED[@]}"; do
    key=${entry%%|*}; hint=${entry#*|}
    [ -n "$(env_value "$key")" ] && continue
    if ! $asked; then
      say "Paste each missing value (typing is hidden; Enter alone skips it)"
      asked=true
    fi
    printf '\n%s\n  where: %s\n  value: ' "$key" "$hint"
    IFS= read -r -s val < /dev/tty || val=""
    echo
    val=$(printf '%s' "$val" | tr -d '\r\n' | sed -E 's/^[[:space:]]+|[[:space:]]+$//g')
    if [ -n "$val" ]; then env_set "$key" "$val"; echo "  saved"; else echo "  skipped"; fi
  done
  $asked || say "Nothing missing."
}

import_env() {
  local src=$1
  [ -f "$src" ] || { echo "No such file: $src" >&2; exit 1; }
  install -d -m 0750 -o root -g "$APP_USER" "$ETC"
  # Drop comments and Vercel's own system variables (VERCEL=1 would switch on
  # Vercel-only scripts); keep everything else exactly as Vercel wrote it.
  grep -Ev '^[[:space:]]*(#|$)|^(NEXT_PUBLIC_)?VERCEL(_[A-Z0-9_]*)?=|^(TURBO|NX)_[A-Z0-9_]*=' "$src" > "$ETC/web.env.new" || true
  install -m 0640 -o root -g "$APP_USER" "$ETC/web.env.new" "$ETC/web.env"
  rm -f "$ETC/web.env.new" "$src"
  clean_env
  say "web.env now has $(grep -c '=' "$ETC/web.env") real values:"
  sed -E 's/=.*//' "$ETC/web.env" | sort | sed 's/^/    /'
  fill_missing
  start_build
}

uninstall() {
  for d in "${DAEMONS[@]}"; do
    launchctl bootout "system/$d" 2>/dev/null || true
    rm -f "/Library/LaunchDaemons/$d.plist"
  done
  rm -f /etc/newsyslog.d/wasfun.conf
  say "Services removed. Files are still in $ROOT and $ETC; the tunnel: sudo cloudflared service uninstall"
}

case "${1:-}" in
  --import-env) import_env "${2:?usage: --import-env FILE}"; exit 0 ;;
  --fill-missing) clean_env; fill_missing; start_build; exit 0 ;;
  --uninstall) uninstall; exit 0 ;;
esac

case "$(uname -m)" in
  arm64) node_arch=arm64 ;;
  x86_64) node_arch=x64 ;;
  *) echo "Unsupported CPU $(uname -m)" >&2; exit 1 ;;
esac

say "Command line tools (git)"
if ! xcode-select -p >/dev/null 2>&1; then
  echo "Install Apple's command line tools first (xcode-select --install), then run this again." >&2
  exit 1
fi
/usr/bin/git --version

say "Power: never sleep, start again after a power cut"
pmset -a sleep 0 disksleep 0 autorestart 1 womp 1
pmset -g | grep -E ' (sleep|disksleep|autorestart) '

say "User $APP_USER"
if ! dscl . -read "/Users/$APP_USER" >/dev/null 2>&1; then
  used=$( { dscl . -list /Users UniqueID; dscl . -list /Groups PrimaryGroupID; } | awk '{print $2}')
  uid=""
  for n in $(seq 400 499); do
    if ! grep -qx "$n" <<<"$used"; then uid=$n; break; fi
  done
  [ -n "$uid" ] || { echo "No free id between 400 and 499" >&2; exit 1; }
  dscl . -create "/Groups/$APP_USER"
  dscl . -create "/Groups/$APP_USER" PrimaryGroupID "$uid"
  dscl . -create "/Groups/$APP_USER" RealName "wasfun.lol web"
  dscl . -create "/Users/$APP_USER"
  dscl . -create "/Users/$APP_USER" UniqueID "$uid"
  dscl . -create "/Users/$APP_USER" PrimaryGroupID "$uid"
  dscl . -create "/Users/$APP_USER" UserShell /usr/bin/false
  dscl . -create "/Users/$APP_USER" NFSHomeDirectory "$ROOT/home"
  dscl . -create "/Users/$APP_USER" RealName "wasfun.lol web"
  dscl . -create "/Users/$APP_USER" Password '*'
  dscl . -create "/Users/$APP_USER" IsHidden 1
  echo "created with id $uid"
fi

say "Directories"
install -d -m 0755 -o root -g wheel "$ROOT" "$ROOT/bin"
install -d -m 0755 -o "$APP_USER" -g "$APP_USER" "$ROOT/releases" "$ROOT/state" "$ROOT/shared" \
  "$ROOT/shared/images-cache" "$ROOT/log"
install -d -m 0700 -o "$APP_USER" -g "$APP_USER" "$ROOT/home" "$ROOT/home/.ssh"
# $ROOT is root-owned, so _wasfun cannot create or replace $ROOT/current. Make it
# a fixed symlink to shared/current (owned by _wasfun); deploy.sh switches that
# one. If a live release is already linked directly, carry it over.
old_target=$(readlink "$ROOT/current" 2>/dev/null || true)
if [ -n "$old_target" ] && [ "$old_target" != "shared/current" ] && [ ! -e "$ROOT/shared/current" ]; then
  ln -sfhn "$old_target" "$ROOT/shared/current"
fi
[ -L "$ROOT/shared/current" ] && chown -h "$APP_USER:$APP_USER" "$ROOT/shared/current"
[ "$old_target" = "shared/current" ] || ln -sfhn shared/current "$ROOT/current"
install -d -m 0750 -o root -g "$APP_USER" "$ETC"
[ -f "$ETC/web.env" ] || install -m 0640 -o root -g "$APP_USER" /dev/null "$ETC/web.env"
if [ ! -f "$ETC/deploy.env" ]; then
  cat > "$ETC/deploy.env" <<'EOF'
# Cloudflare cache purge after each deploy (docs/operations/mac-mini-hosting.md).
# CF_ZONE_ID: Cloudflare -> wasfun.lol -> Overview -> API -> Zone ID
# CF_API_TOKEN: a token with only "Zone - Cache Purge - Purge" on wasfun.lol
CF_ZONE_ID=
CF_API_TOKEN=
# background (default): builds use only spare CPU, so games never stutter.
# normal: faster builds.
WASFUN_BUILD_PRIORITY=background
EOF
  chown root:"$APP_USER" "$ETC/deploy.env"; chmod 0640 "$ETC/deploy.env"
fi

say "Node.js $NODE_MAJOR (official build, checksum verified)"
if ! "$ROOT/node/bin/node" --version 2>/dev/null | grep -q "^v$NODE_MAJOR\."; then
  tmp=$(mktemp -d)
  base="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  tarball=$(grep -oE "node-v[0-9.]+-darwin-$node_arch\.tar\.gz" "$tmp/SHASUMS256.txt" | head -1)
  curl -fsSL "$base/$tarball" -o "$tmp/$tarball"
  (cd "$tmp" && grep " $tarball\$" SHASUMS256.txt | shasum -a 256 -c -)
  rm -rf "$ROOT/node.new" && mkdir -p "$ROOT/node.new"
  tar -xzf "$tmp/$tarball" -C "$ROOT/node.new" --strip-components=1
  chown -R root:wheel "$ROOT/node.new"
  rm -rf "$ROOT/node" && mv "$ROOT/node.new" "$ROOT/node"
  rm -rf "$tmp"
fi
"$ROOT/node/bin/node" --version

say "Scripts and services"
for f in env.sh web-run.sh wasfun-deploy rollback.sh; do
  install -m 0755 -o root -g wheel "$HERE/$f" "$ROOT/bin/$f"
done
cat > /etc/newsyslog.d/wasfun.conf <<EOF
# logfilename               [owner:group]        mode count size(KB) when flags
$ROOT/log/web.log      $APP_USER:$APP_USER  644  5     10240    *    NJ
$ROOT/log/deploy.log   $APP_USER:$APP_USER  644  5     10240    *    NJ
EOF

say "Read-only GitHub deploy key for $APP_USER"
[ -f "$KEY" ] || as_app ssh-keygen -q -t ed25519 -N '' -C "wasfun-mac-mini-deploy" -f "$KEY"
grep -qF "$GITHUB_HOST_KEY" "$ROOT/home/.ssh/known_hosts" 2>/dev/null || echo "$GITHUB_HOST_KEY" >> "$ROOT/home/.ssh/known_hosts"
chown "$APP_USER:$APP_USER" "$ROOT/home/.ssh/known_hosts"

say "cloudflared"
if ! command -v cloudflared >/dev/null && [ ! -x /opt/homebrew/bin/cloudflared ] && [ ! -x /usr/local/bin/cloudflared ]; then
  brew=$(command -v brew || ls /opt/homebrew/bin/brew /usr/local/bin/brew 2>/dev/null | head -1 || true)
  if [ -n "$brew" ] && [ -n "${SUDO_USER:-}" ]; then
    sudo -u "$SUDO_USER" -H "$brew" install cloudflared
  else
    echo "Homebrew not found: install cloudflared from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
  fi
fi
for c in cloudflared /opt/homebrew/bin/cloudflared /usr/local/bin/cloudflared; do
  if command -v "$c" >/dev/null 2>&1; then "$c" --version; break; fi
done

say "Repository"
if [ ! -d "$ROOT/repo.git" ]; then
  if err=$(as_app env GIT_SSH_COMMAND="$SSH_CMD" /usr/bin/git ls-remote "$REPO_SSH" HEAD 2>&1 >/dev/null); then
    # $ROOT is root-owned, so the app user cannot create repo.git itself.
    install -d -m 0755 -o "$APP_USER" -g "$APP_USER" "$ROOT/repo.git"
    as_app env GIT_SSH_COMMAND="$SSH_CMD" /usr/bin/git clone --bare --quiet "$REPO_SSH" "$ROOT/repo.git" \
      || { rm -rf "$ROOT/repo.git"; exit 1; }
    as_app /usr/bin/git --git-dir="$ROOT/repo.git" config core.sshCommand "$SSH_CMD"
    as_app /usr/bin/git --git-dir="$ROOT/repo.git" config remote.origin.fetch '+refs/heads/main:refs/heads/main'
  else
    cat <<EOF

Could not read the repository over SSH. GitHub / git said:
$(printf '%s\n' "$err" | tail -3 | sed 's/^/  /')

Only if that says "Permission denied (publickey)" is the deploy key missing. Add it as a READ-ONLY deploy key:
  GitHub -> jasonzoidclawd-rgb/wasfun.lol -> Settings -> Deploy keys -> Add deploy key
  Title: mac-mini    (leave "Allow write access" OFF)
  Key:

$(cat "$KEY.pub")

Then run this script again.
EOF
    exit 0
  fi
fi

say "launchd daemons"
for d in "${DAEMONS[@]}"; do
  install -m 0644 -o root -g wheel "$HERE/$d.plist" "/Library/LaunchDaemons/$d.plist"
  launchctl bootout "system/$d" 2>/dev/null || true
  # bootout returns before a running job (a deploy mid-build) has stopped;
  # bootstrapping then fails with "5: Input/output error". Wait until it is gone.
  for _ in $(seq 1 30); do launchctl print "system/$d" >/dev/null 2>&1 || break; sleep 1; done
  launchctl bootstrap system "/Library/LaunchDaemons/$d.plist"
done

say "Done. Status:"
[ -s "$ETC/web.env" ] || echo "  - $ETC/web.env is EMPTY: import Vercel's variables (--import-env FILE). Nothing builds until then."
grep -q '^CF_API_TOKEN=.' "$ETC/deploy.env" || echo "  - $ETC/deploy.env has no Cloudflare token yet (deploys cannot purge the cache)."
pgrep -q cloudflared || echo "  - cloudflared is not connected: paste the 'sudo cloudflared service install ...' line from the Cloudflare dashboard."
echo "  - Build log: tail -f $ROOT/log/deploy.log   (full npm output: $ROOT/state/build.log)"
echo "  - Serving: $(cat "$ROOT/state/last-result" 2>/dev/null || echo 'nothing yet')"
if fdesetup isactive >/dev/null 2>&1; then
  echo "  - FileVault is ON: after a restart nothing runs until someone logs in once."
fi
