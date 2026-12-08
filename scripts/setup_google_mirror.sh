#!/usr/bin/env bash
# One-time owner setup for the BigQuery mirror and the Drive backup (owner card 2026-12-08). Run on the Mac mini
# (the CI runner host) from the repo folder:  bash scripts/setup_google_mirror.sh  (safe to run again)
# Every sign-in happens in your browser; no secret is printed. What it does:
#   1. brew installs what the two workflows need on the runner: libpq (pg_dump 17+), rclone; and gcloud if missing.
#   2. gcloud sign-in (use the Google AI Pro account), a project, billing link, BigQuery on, a service account that
#      can only edit BigQuery data and run jobs, its key straight into the repo secret BQ_MIRROR_SA_JSON.
#   3. A Cloud Storage bucket <project>-backups the same service account can write (no extra sign-in).
#   4. A random backup passphrase into the secret BACKUP_PASSPHRASE and your login Keychain
#      (service "wasfun-backup-passphrase"); without it the backups cannot be opened.
#   5. Asks you to paste the Supabase "Session pooler" connection string -> secret SUPABASE_DB_URL.
set -euo pipefail
REPO=jasonzoidclawd-rgb/wasfun.lol
SA=bq-mirror

say() { printf '\n== %s\n' "$*"; }
command -v brew >/dev/null || { echo "Homebrew is needed"; exit 1; }
command -v gh >/dev/null || brew install gh
gh auth status -h github.com >/dev/null 2>&1 || gh auth login -h github.com -w

say "1/5 tools"
brew list libpq >/dev/null 2>&1 || brew install libpq
command -v rclone >/dev/null || brew install rclone
command -v gcloud >/dev/null || brew install --cask google-cloud-sdk
command -v gcloud >/dev/null || export PATH="$(brew --prefix)/share/google-cloud-sdk/bin:$PATH"

say "2/5 Google Cloud (sign in with the Google AI Pro account)"
has_secret() { gh secret list -R "$REPO" --json name --jq '.[].name' | grep -qx "$1"; }
if has_secret BQ_MIRROR_SA_JSON && has_secret BQ_MIRROR_PROJECT_ID; then
  echo "BigQuery secrets already set - skipping (a re-run would only add another key)."
else
  gcloud auth login --brief
  PROJECT=${BQ_MIRROR_PROJECT_ID:-wasfun-mirror-$(openssl rand -hex 3)}
  gcloud projects describe "$PROJECT" >/dev/null 2>&1 || gcloud projects create "$PROJECT" --name="wasfun mirror"
  accounts=$(gcloud billing accounts list --filter=open=true --format='value(name)')
  if [ "$(printf '%s\n' "$accounts" | grep -c .)" -ne 1 ]; then
    echo "Billing accounts found:"; gcloud billing accounts list
    read -r -p "Billing account id to use (the AI Pro / Developer Program credits one): " accounts
  fi
  gcloud billing projects link "$PROJECT" --billing-account="${accounts##*/}"
  gcloud services enable bigquery.googleapis.com --project "$PROJECT"
  email="$SA@$PROJECT.iam.gserviceaccount.com"
  gcloud iam service-accounts describe "$email" --project "$PROJECT" >/dev/null 2>&1 \
    || gcloud iam service-accounts create "$SA" --project "$PROJECT" --display-name="wasfun BigQuery mirror"
  for role in roles/bigquery.dataEditor roles/bigquery.jobUser; do
    gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$email" --role="$role" --condition=None >/dev/null
  done
  key=$(mktemp); trap 'rm -f "$key"' EXIT
  gcloud iam service-accounts keys create "$key" --iam-account="$email" --project "$PROJECT"
  gh secret set BQ_MIRROR_SA_JSON -R "$REPO" < "$key"
  gh secret set BQ_MIRROR_PROJECT_ID -R "$REPO" -b "$PROJECT"
fi

say "3/5 Cloud Storage bucket for backups (owner card 2026-12-08: rclone's shared Drive sign-in was rate-limited)"
PROJECT=${PROJECT:-${BQ_MIRROR_PROJECT_ID:?run with BQ_MIRROR_PROJECT_ID=<project id> when the BigQuery step was skipped}}
bucket="gs://$PROJECT-backups"
gcloud storage buckets describe "$bucket" >/dev/null 2>&1 \
  || gcloud storage buckets create "$bucket" --project "$PROJECT" --location us-central1 --uniform-bucket-level-access
gcloud storage buckets add-iam-policy-binding "$bucket" \
  --member="serviceAccount:$SA@$PROJECT.iam.gserviceaccount.com" --role=roles/storage.objectAdmin >/dev/null

say "4/5 backup passphrase (kept in your Keychain)"
if ! pass=$(security find-generic-password -s wasfun-backup-passphrase -w 2>/dev/null); then
  pass=$(openssl rand -base64 32)
  security add-generic-password -a wasfun -s wasfun-backup-passphrase -w "$pass"
fi
printf '%s' "$pass" | gh secret set BACKUP_PASSPHRASE -R "$REPO"

say "5/5 Supabase connection"
echo "Supabase dashboard -> Connect -> Session pooler -> copy the URI and put your database password in it."
gh secret set SUPABASE_DB_URL -R "$REPO"

say "Done. Starting one run of each workflow (works once the PR that adds them is merged):"
gh workflow run bigquery-mirror.yml -R "$REPO" -f full=true || echo "bigquery-mirror not on main yet; it runs hourly once merged"
gh workflow run supabase-backup.yml -R "$REPO" || echo "supabase-backup not on main yet; it runs nightly once merged"
echo "Project: $PROJECT. Runs: https://github.com/$REPO/actions"
