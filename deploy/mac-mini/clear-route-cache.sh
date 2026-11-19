#!/usr/bin/env bash
# Usage: clear-route-cache.sh <releases dir> <live release>
# Removes the page cache Next.js writes while serving
# (.next/server/route-cache) from every release that is not live. None of it
# comes from the build: the server writes it on first request and writes it
# again if rollback.sh switches back. Measured 2026-11-19: 5.7 GB on the
# release kept for rollback, 8.7 GB on the live one.
set -euo pipefail
releases=$1
live=$2
find "$releases" -mindepth 1 -maxdepth 1 -type d | while read -r rel_dir; do
  [ "$rel_dir" = "$live" ] || rm -rf "$rel_dir/.next/server/route-cache"
done
