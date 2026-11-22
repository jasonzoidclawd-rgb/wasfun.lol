#!/usr/bin/env bash
# Copy Lauren Tan's pstack (MIT, github.com/cursor/plugins) into .claude/ at a
# pinned commit, so every Claude Code session in this repo has it, cloud ones
# included. The plugin install route did not load pstack in a cloud session
# (2026-11-22), and project skills do.
#
#   bash scripts/vendor_pstack.sh [commit]     (default: the commit in .claude/pstack.lock)
#
# Layout: .claude/ is pstack's root, so its relative links work unchanged:
# .claude/skills/<name>/, .claude/agents/, .claude/docs/, .claude/README.md,
# .claude/LICENSE. Read .claude/docs/harness/claude-code.md for the name map.
# Skipped: statechart (TLA+/Java model checker, 4 MB), make-bot-ui (Grok Bot),
# ketchup-video, and the guide's images.
#
# One local patch, re-applied on every run and checked: worker.md opens PRs as
# drafts, because here the owner presses Ready and a merge to main deploys.
# Everything else that differs for this repo lives in CLAUDE.md "pstack".
#
# Reruns are idempotent: files listed in the lock from the last run are removed
# first, so a skill dropped upstream disappears, and repo-owned skills
# (creator-distill, slice-contract, test-league-augment-overlay, verify-wasfun)
# are never touched.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
lock="$root/.claude/pstack.lock"
sha=${1:-$( [ -f "$lock" ] && sed -n 's/^commit //p' "$lock" | head -1 )}
[ -n "$sha" ] || { echo "usage: $0 <cursor/plugins commit>" >&2; exit 2; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$tmp" init -q
git -C "$tmp" remote add origin https://github.com/cursor/plugins.git
git -C "$tmp" fetch -q --depth 1 origin "$sha"
git -C "$tmp" -c advice.detachedHead=false checkout -q FETCH_HEAD -- harness/pstack/claude-code
src="$tmp/harness/pstack/claude-code"

skip_skills="statechart make-bot-ui ketchup-video"

if [ -f "$lock" ]; then
  sed -n 's/^file //p' "$lock" | while IFS= read -r f; do rm -f "$root/.claude/$f"; done
  find "$root/.claude/skills" "$root/.claude/agents" "$root/.claude/docs" -type d -empty -delete 2>/dev/null || true
fi

files=()
while IFS= read -r rel; do
  case "$rel" in
    docs/guide/images/*) continue ;;
    plugin.json|.claude-plugin/*) continue ;;
  esac
  name=${rel#skills/}; name=${name%%/*}
  case "$rel" in skills/*) case " $skip_skills " in *" $name "*) continue ;; esac ;; esac
  case "$rel" in
    skills/creator-distill/*|skills/slice-contract/*|skills/test-league-augment-overlay/*|skills/verify-wasfun/*)
      echo "pstack ships $rel, which collides with a repo skill" >&2; exit 1 ;;
  esac
  mkdir -p "$root/.claude/$(dirname "$rel")"
  cp -p "$src/$rel" "$root/.claude/$rel"
  files+=("$rel")
done < <(cd "$src" && find . -type f | sed 's|^\./||' | LC_ALL=C sort)

worker="$root/.claude/skills/poteto-mode/worker.md"
from='- Open every PR ready for review, never as a draft.'
to='- Open every PR as a draft. In wasfun.lol the owner presses Ready, and a merge to `main` is a production deploy, so never merge.'
grep -qxF -- "$from" "$worker" || { echo "worker.md no longer has the ready-PR line; update the patch in $0" >&2; exit 1; }
python3 -I - "$worker" "$from" "$to" <<'PY'
import sys
path, old, new = sys.argv[1:]
text = open(path, encoding="utf-8").read()
open(path, "w", encoding="utf-8").write(text.replace(old, new, 1))
PY

{
  echo "# Written by scripts/vendor_pstack.sh. Do not edit by hand."
  echo "source https://github.com/cursor/plugins/tree/$sha/harness/pstack/claude-code"
  echo "commit $sha"
  echo "version $(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' "$src/plugin.json")"
  echo "patched skills/poteto-mode/worker.md (draft PRs, never merge)"
  printf 'file %s\n' "${files[@]}"
} > "$lock"

echo "pstack $sha: ${#files[@]} files in .claude/"
