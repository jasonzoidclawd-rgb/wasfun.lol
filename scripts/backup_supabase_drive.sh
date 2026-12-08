#!/usr/bin/env bash
# Nightly encrypted Supabase dump to Google Drive (owner decision 2026-12-08, card "重查詢搬 BigQuery + 備份到 Drive":
# Drive storage comes with the owner's Google AI Pro plan). Runs in .github/workflows/supabase-backup.yml on the Mini.
#
# What: pg_dump (custom format) of the public and auth schemas, no owners or grants (the schema itself is in
# supabase/migrations). telemetry_participants (560 MB on 2026-12-08) is a sequential read of the whole table, the
# kind of read that used up the Disk IO budget, so its rows are dumped on Sundays only; other nights keep its
# definition and skip its rows. auth holds account e-mails, so the file is encrypted (AES-256, PBKDF2) before it
# leaves the Mini; without BACKUP_PASSPHRASE nothing is uploaded.
#
# Where: with RCLONE_CONF (an rclone.conf with a Drive remote) to Google Drive; otherwise, with the BigQuery mirror's
# service account (BQ_MIRROR_SA_JSON + BQ_MIRROR_PROJECT_ID), to the Cloud Storage bucket <project>-backups. The
# second route exists because rclone's shared Drive sign-in hit Google's rate limit on 2026-12-08.
# Env: SUPABASE_DB_URL (session pooler URI, IPv4), BACKUP_PASSPHRASE, RCLONE_CONF or BQ_MIRROR_SA_JSON +
# BQ_MIRROR_PROJECT_ID, BACKUP_REMOTE (overrides the destination), BACKUP_KEEP_DAYS (default 30),
# BACKUP_FULL=1 to include telemetry_participants rows on any day.
# Restore: openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in X.dump.enc -out X.dump -pass env:BACKUP_PASSPHRASE
#          pg_restore --no-owner --no-privileges -d <target> X.dump
set -euo pipefail

for name in SUPABASE_DB_URL BACKUP_PASSPHRASE; do
  if [ -z "${!name:-}" ]; then echo "Supabase backup not configured ($name missing) - skipping."; exit 0; fi
done
if [ -z "${RCLONE_CONF:-}" ] && { [ -z "${BQ_MIRROR_SA_JSON:-}" ] || [ -z "${BQ_MIRROR_PROJECT_ID:-}" ]; }; then
  echo "Supabase backup not configured (no RCLONE_CONF and no BigQuery service account) - skipping."; exit 0
fi

PG_DUMP=""
for candidate in /opt/homebrew/opt/libpq/bin/pg_dump /usr/local/opt/libpq/bin/pg_dump "$(command -v pg_dump || true)"; do
  [ -n "$candidate" ] && [ -x "$candidate" ] && { PG_DUMP="$candidate"; break; }
done
if [ -z "$PG_DUMP" ]; then echo "::error::pg_dump not found (brew install libpq)"; exit 1; fi
major=$("$PG_DUMP" --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')
if [ "$major" -lt 17 ]; then echo "::error::pg_dump $major is older than the server (17); brew upgrade libpq"; exit 1; fi
command -v rclone >/dev/null || { echo "::error::rclone not found (brew install rclone)"; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077
if [ -n "${RCLONE_CONF:-}" ]; then
  printf '%s\n' "$RCLONE_CONF" > "$work/rclone.conf"
  default_remote=wasfun-drive:wasfun-backups/supabase
else
  : > "$work/rclone.conf"
  export RCLONE_CONFIG_WASFUNGCS_TYPE="google cloud storage"
  export RCLONE_CONFIG_WASFUNGCS_SERVICE_ACCOUNT_CREDENTIALS="$BQ_MIRROR_SA_JSON"
  export RCLONE_CONFIG_WASFUNGCS_BUCKET_POLICY_ONLY=true
  default_remote="wasfungcs:$BQ_MIRROR_PROJECT_ID-backups/supabase"
fi
export RCLONE_CONFIG="$work/rclone.conf"

full=${BACKUP_FULL:-}
[ "$(date -u +%u)" = "7" ] && full=1
stamp=$(date -u +%Y-%m-%dT%H%MZ)
kind=$([ -n "$full" ] && echo full || echo nightly)
file="supabase-$stamp-$kind.dump"
exclude=()
[ -z "$full" ] && exclude=(--exclude-table-data=public.telemetry_participants)

"$PG_DUMP" "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges --schema=public --schema=auth \
  ${exclude[@]+"${exclude[@]}"} --file="$work/$file"
openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in "$work/$file" -out "$work/$file.enc" -pass env:BACKUP_PASSPHRASE
rm -f "$work/$file"
# Prove the upload can be decrypted before keeping it: the first bytes must be pg_dump's "PGDMP" header.
head_bytes=$(openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "$work/$file.enc" -pass env:BACKUP_PASSPHRASE 2>/dev/null | head -c 5 || true)
[ "$head_bytes" = "PGDMP" ] || { echo "::error::encrypted dump does not decrypt to a pg_dump file"; exit 1; }

remote=${BACKUP_REMOTE:-$default_remote}
rclone copyto "$work/$file.enc" "$remote/$file.enc"
size=$(rclone size --json "$remote/$file.enc" | sed -E 's/.*"bytes":([0-9]+).*/\1/')
local_size=$(wc -c < "$work/$file.enc" | tr -d ' ')
[ "$size" = "$local_size" ] || { echo "::error::Drive copy is $size bytes, local $local_size"; exit 1; }
rclone delete --min-age "${BACKUP_KEEP_DAYS:-30}d" --include 'supabase-*.dump.enc' "$remote"
echo "Uploaded $file.enc ($local_size bytes, $kind) to $remote"
