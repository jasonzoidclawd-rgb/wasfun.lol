#!/usr/bin/env bash
# Tell CI whether a change can alter the built website or the overlay build, so a
# docs- or scripts-only change does not pay for a full `next build` (4-6 GB of
# SSD writes each) on the Mac mini.
#
#   bash scripts/ci-changed-paths.sh [base-ref]     prints web=<true|false> and overlay=<true|false>
#
# In GitHub Actions the same two lines are appended to $GITHUB_OUTPUT.
#
# Base: the argument, else a pull request's base (HEAD^1 of the merge commit),
# else the push's previous head (WASFUN_CI_BEFORE), else HEAD^1. Anything that
# cannot be worked out answers true: a skipped build must never be a guess.
#
# WEB_PATHS is deploy/mac-mini/deploy.sh's list plus the files CI itself builds
# and checks with; web-paths.test.ts keeps it a superset of the deploy list.
set -uo pipefail

WEB_PATHS=(
  src public messages data/internal package.json package-lock.json next.config.ts
  tsconfig.json tsconfig.build.json postcss.config.mjs eslint.config.mjs .env.production
  scripts/fetch-icons.mjs scripts/build-overlay-changes.ts
  overlay/scripts/overlay-payload.mjs scripts/bigquery/private-calibration-schema.json
  scripts/verify_public_bundle_boundary.py scripts/lint_rendered_html.py
  scripts/ci-changed-paths.sh scripts/install-deps.sh
  deploy/mac-mini/deploy.sh deploy/mac-mini/build-lock.sh
  .github/workflows/ci.yml
)
OVERLAY_PATHS=(overlay scripts/ci-changed-paths.sh scripts/install-deps.sh .github/workflows/ci.yml)

if [ "${1:-}" = "--print-web-paths" ]; then
  printf '%s\n' "${WEB_PATHS[@]}"
  exit 0
fi

base=${1:-}
if [ -z "$base" ]; then
  if [ "${GITHUB_EVENT_NAME:-}" = push ] && [ -n "${WASFUN_CI_BEFORE:-}" ] \
    && ! printf '%s' "$WASFUN_CI_BEFORE" | grep -qE '^0+$'; then
    base=$WASFUN_CI_BEFORE
  else
    base=HEAD^1
  fi
fi

emit() {
  echo "web=$1"
  echo "overlay=$2"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    { echo "web=$1"; echo "overlay=$2"; } >> "$GITHUB_OUTPUT"
  fi
  exit 0
}

if ! git rev-parse --verify --quiet "$base^{commit}" >/dev/null 2>&1; then
  echo "ci-changed-paths: cannot find base '$base'; assuming everything changed" >&2
  emit true true
fi

# Changed paths, or true/true when git cannot say.
if ! changed=$(git diff --name-only "$base" HEAD 2>/dev/null); then
  echo "ci-changed-paths: git diff failed; assuming everything changed" >&2
  emit true true
fi

# Test-only edits still run the full test suite and lint, but cannot change the
# production bundle. Exclude them from the web-build decision: on the persistent
# Mac mini a Next.js build writes several GB and the test runner needs no build.
web_changed=$(printf '%s\n' "$changed" | grep -Ev '(^|/)__tests__/|(^|/)[^/]+\.(test|spec)\.[^/]+$' || true)

touches() {
  local paths=$1
  shift
  local path
  for path in "$@"; do
    # exact file, or anything under a directory
    if printf '%s\n' "$paths" | grep -qxF -- "$path" \
      || printf '%s\n' "$paths" | grep -q -- "^${path%/}/"; then
      return 0
    fi
  done
  return 1
}

web=false
overlay=false
touches "$web_changed" "${WEB_PATHS[@]}" && web=true
touches "$changed" "${OVERLAY_PATHS[@]}" && overlay=true
emit "$web" "$overlay"
