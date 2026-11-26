#!/usr/bin/env bash
# Runs one script with no network and a filesystem that holds only system files, node, and this mcp/ folder
# (read-only, except mcp/workspace and mcp/skills), plus the bridge socket. Kernel namespaces, no root needed.
# Usage: sandbox-linux.sh <mcp dir> <bridge socket> <script path inside mcp/>
set -euo pipefail
MCP=$(realpath "$1"); SOCK=$(realpath "$2"); SCRIPT=$(realpath "$3")
case "$SCRIPT" in "$MCP"/*) ;; *) echo "sandbox: script must live inside $MCP" >&2; exit 2 ;; esac
NODE_PREFIX=$(dirname "$(dirname "$(readlink -f "$(command -v node)")")")
ROOT=$(mktemp -d)
exec unshare --user --map-root-user --mount --net --pid --fork --kill-child -- bash -c '
set -euo pipefail
R=$1 MCP=$2 SOCK=$3 SCRIPT=$4 NODE_PREFIX=$5
mount -t tmpfs -o size=256m tmpfs "$R"
ro() { mkdir -p "$R$2"; mount --rbind "$1" "$R$2"; mount -o remount,bind,ro "$R$2" 2>/dev/null || mount -o remount,bind,ro,nosuid,nodev "$R$2"; }
for d in /usr /lib /lib32 /lib64 /bin /sbin; do
  if [ -L "$d" ]; then ln -s "$(readlink "$d")" "$R$d"; elif [ -d "$d" ]; then ro "$d" "$d"; fi
done
case "$NODE_PREFIX" in /usr|/usr/*) ;; *) ro "$NODE_PREFIX" "$NODE_PREFIX" ;; esac
mkdir -p "$R/dev" "$R/tmp" "$R/proc" "$R/run" "$R/etc"
for f in null zero random urandom; do touch "$R/dev/$f"; mount --bind "/dev/$f" "$R/dev/$f"; done
mount -t proc proc "$R/proc"
ro "$MCP" /project/mcp
for w in workspace skills; do mkdir -p "$MCP/$w"; mount --bind "$MCP/$w" "$R/project/mcp/$w"; done
touch "$R/run/bridge.sock"; mount --bind "$SOCK" "$R/run/bridge.sock"
REL=${SCRIPT#"$MCP"/}
cd "$R/project/mcp"
exec chroot "$R" /usr/bin/env -i PATH="$NODE_PREFIX/bin:/usr/bin:/bin" HOME=/tmp CODEMODE_SOCK=/run/bridge.sock \
  sh -c "cd /project/mcp && exec node --no-warnings \"\$0\"" "$REL"
' _ "$ROOT" "$MCP" "$SOCK" "$SCRIPT" "$NODE_PREFIX"
