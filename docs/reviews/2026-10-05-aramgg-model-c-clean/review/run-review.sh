#!/bin/bash
# One reviewer of the clean Model C integration: GPT-6 Astra at reasoning effort medium, through codex exec.
#
#     run-review.sh REVIEW_DIR A|B
#
# Reviewers A and B run this same script on the same frozen bundle (REVIEW_DIR/master) and the same prompt (its
# PROMPT.md). It refuses to run with ARAMGG_DATA_API_KEY or WASFUN_ARAMGG_LANE set, or when a login shell (codex runs
# every command in one) sets either. It copies the master to REVIEW_DIR/<reviewer>/bundle and checks the copy's manifest
# and digest; for A it then touches REVIEW_DIR/.marker-A-start, which seal.py and seal_check.py date A's start by.
# codex exec then runs in the copy:
# - model gpt-6-astra, reasoning effort medium;
# - the workspace-write sandbox: writes only in the copy, not in /tmp or TMPDIR (TMPDIR is the copy's scratch/tmp), no
#   network, no web search;
# - user config, rules, project docs, memories, multi-agent, apps, plugins, hooks, browser and computer use, image
#   generation, goals, shell snapshots, skill search and tool suggestions off; ephemeral (no session file);
# - the prompt on stdin; the final answer bound to the bundle's output schema, in output.json.
# Then it checks that no bundle file changed.
#
# What ran is proven from codex's stderr (RUST_LOG below) by model_proof.py, beside this script, on three levels:
# requested (codex's telemetry), sent (every request on the websocket) and served (the server's own response objects),
# with any reroute or fallback; it writes init-and-usage.json, those fields and counts only. stderr.txt holds the
# conversation as sent and received: it stays in REVIEW_DIR and is never committed.
# Writes REVIEW_DIR/<reviewer>/{events.jsonl,output.json,stderr.txt,init-and-usage.json,run.json} and
# REVIEW_DIR/<reviewer>/exit last. Prints one line of model proof and nothing of the review.
set -u
R=$(cd "$1" && pwd -P)
NAME=$2
case "$NAME" in A|B) ;; *) echo "usage: run-review.sh REVIEW_DIR A|B" >&2; exit 2;; esac
MASTER=$R/master
HERE=$(cd "$(dirname "$0")" && pwd -P)
D=$R/$NAME
PY=/usr/bin/python3
CODEX=/opt/homebrew/bin/codex
NATIVE=/opt/homebrew/lib/node_modules/@openai/codex/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/bin/codex
MODEL=gpt-6-astra
EFFORT=medium
if [ -e "$D" ]; then echo "$D exists: refusing" >&2; exit 2; fi
mkdir -p "$D"
for v in ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE; do
  if [ -n "$(eval echo "\${$v+x}")" ]; then echo "$v is set: refusing" > "$D/exit"; exit 3; fi
done
LOGIN=$(env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE /bin/zsh -lc /usr/bin/env | /usr/bin/grep -c -E '^(ARAMGG_DATA_API_KEY|WASFUN_ARAMGG_LANE)=')
if [ "$LOGIN" != 0 ]; then echo "a login shell sets the key or the lane: refusing" > "$D/exit"; exit 3; fi
$PY -c "import shutil,sys; shutil.copytree(sys.argv[1], sys.argv[2])" "$MASTER" "$D/bundle" || { echo "copy failed" > "$D/exit"; exit 4; }
check() {  # every manifest line holds, and the manifest's digest is the master's
  (cd "$D/bundle" && /usr/bin/shasum -a 256 -c MANIFEST.sha256 > /dev/null 2>&1) && \
    [ "$(/usr/bin/shasum -a 256 "$D/bundle/MANIFEST.sha256" | cut -d' ' -f1)" = "$(/usr/bin/shasum -a 256 "$MASTER/MANIFEST.sha256" | cut -d' ' -f1)" ]
}
check || { echo "copy differs from the master" > "$D/exit"; exit 5; }
VERSION=$("$CODEX" --version 2>&1 | head -1)
NATIVE_SHA=$(/usr/bin/shasum -a 256 "$NATIVE" | cut -d' ' -f1)
if [ "$NAME" = A ]; then touch "$R/.marker-A-start"; fi
START=$(TZ=Asia/Taipei date '+%Y-%m-%d %H:%M:%S %z')
S=$(date +%s)
mkdir -p "$D/bundle/scratch/tmp"
env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE TMPDIR="$D/bundle/scratch/tmp" \
  RUST_LOG="codex_otel=info,tungstenite::protocol=trace,tungstenite::protocol::frame=off" \
  "$CODEX" exec -m "$MODEL" -c model_reasoning_effort="$EFFORT" -c web_search=disabled -c project_doc_max_bytes=0 \
  -c sandbox_workspace_write.network_access=false -c sandbox_workspace_write.exclude_slash_tmp=true \
  -c sandbox_workspace_write.exclude_tmpdir_env_var=true \
  --disable memories --disable multi_agent --disable apps --disable plugins --disable browser_use \
  --disable browser_use_external --disable computer_use --disable in_app_browser --disable image_generation \
  --disable hooks --disable goals --disable shell_snapshot --disable skill_search --disable tool_suggest \
  --ignore-user-config --ignore-rules --ephemeral --skip-git-repo-check \
  --sandbox workspace-write -C "$D/bundle" --json -o "$D/output.json" \
  --output-schema "$D/bundle/review-output.schema.json" - < "$MASTER/PROMPT.md" > "$D/events.jsonl" 2> "$D/stderr.txt"
CODE=$?
END=$(TZ=Asia/Taipei date '+%Y-%m-%d %H:%M:%S %z')
if check; then INTACT=true; else INTACT=false; fi
$PY -B "$HERE/model_proof.py" "$D" "$MODEL" "$EFFORT"
THREAD=$($PY -c "import json,sys; e=json.loads(open(sys.argv[1]).readline() or '{}'); print(e.get('thread_id', ''))" "$D/events.jsonl" 2>/dev/null)
DIGEST=$(/usr/bin/shasum -a 256 "$MASTER/MANIFEST.sha256" | cut -d' ' -f1)
PROMPT_SHA=$(/usr/bin/shasum -a 256 "$MASTER/PROMPT.md" | cut -d' ' -f1)
cat > "$D/run.json" <<JSON
{"reviewer": "$NAME", "model": "$MODEL", "reasoningEffort": "$EFFORT", "codex": "$VERSION", "codexBinarySha256": "$NATIVE_SHA",
 "sandbox": "workspace-write", "threadId": "$THREAD", "started": "$START", "ended": "$END", "seconds": $(( $(date +%s) - S )),
 "exit": $CODE, "manifestVerifiedBefore": true, "bundleDigest": "$DIGEST", "promptSha256": "$PROMPT_SHA",
 "bundleIntactAfter": $INTACT}
JSON
echo "$CODE" > "$D/exit"
