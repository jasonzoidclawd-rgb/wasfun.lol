#!/bin/bash
# One GPT-6.1-Sol review of the frozen bundle.   run-review.sh NAME [REVIEW_DIR]
# Copies REVIEW_DIR/master (default dr/review) to REVIEW_DIR/NAME/bundle, checks the copy's manifest and digest, runs codex exec there
# (workspace-write sandbox: writes only in the copy, not /tmp or TMPDIR, no network; user config, rules, memories, plugins, apps, hooks,
# web search and multi-agent off; ephemeral), the prompt read from the master's PROMPT.md on stdin, then checks that no
# bundle file changed. Writes REVIEW_DIR/NAME/{events.jsonl,output.json,stderr.txt,run.json} and REVIEW_DIR/NAME/exit last.
set -u
NAME=$1
SP=/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad
PY=$SP/venv311/bin/python
R=${2:-$SP/dr/review}
MASTER=$R/master
D=$R/$NAME
for v in ARAMGG_DATA_API_KEY WASFUN_ARAMGG_LANE; do
  if [ -n "$(eval echo "\${$v+x}")" ]; then echo "$v is set: refusing" > "$D/exit"; exit 3; fi
done
mkdir -p "$D"
$PY -c "import shutil,sys; shutil.copytree(sys.argv[1], sys.argv[2])" "$MASTER" "$D/bundle" || { echo "copy failed" > "$D/exit"; exit 4; }
check() {  # every manifest line holds, and the manifest's digest is the master's
  (cd "$D/bundle" && /usr/bin/shasum -a 256 -c MANIFEST.sha256 > /dev/null 2>&1) && \
    [ "$(/usr/bin/shasum -a 256 "$D/bundle/MANIFEST.sha256" | cut -d' ' -f1)" = "$(/usr/bin/shasum -a 256 "$MASTER/MANIFEST.sha256" | cut -d' ' -f1)" ]
}
check || { echo "copy differs from the master" > "$D/exit"; exit 5; }
START=$(TZ=Asia/Taipei date '+%Y-%m-%d %H:%M:%S %z')
S=$(date +%s)
mkdir -p "$D/bundle/scratch/tmp"
env -u ARAMGG_DATA_API_KEY -u WASFUN_ARAMGG_LANE TMPDIR="$D/bundle/scratch/tmp" codex exec \
  -m gpt-6.1-sol -c model_reasoning_effort=max -c web_search=disabled \
  -c sandbox_workspace_write.network_access=false -c sandbox_workspace_write.exclude_slash_tmp=true \
  -c sandbox_workspace_write.exclude_tmpdir_env_var=true \
  --disable memories --disable multi_agent --disable apps --disable plugins --disable browser_use \
  --disable browser_use_external --disable computer_use --disable in_app_browser --disable image_generation \
  --disable hooks --ignore-user-config --ignore-rules --ephemeral --skip-git-repo-check \
  --sandbox workspace-write -C "$D/bundle" --json -o "$D/output.json" \
  --output-schema "$D/bundle/review-output.schema.json" - < "$MASTER/PROMPT.md" > "$D/events.jsonl" 2> "$D/stderr.txt"
CODE=$?
END=$(TZ=Asia/Taipei date '+%Y-%m-%d %H:%M:%S %z')
if check; then INTACT=true; else INTACT=false; fi
DIGEST=$(/usr/bin/shasum -a 256 "$MASTER/MANIFEST.sha256" | cut -d' ' -f1)
PROMPT_SHA=$(/usr/bin/shasum -a 256 "$MASTER/PROMPT.md" | cut -d' ' -f1)
cat > "$D/run.json" <<JSON
{"reviewer": "$NAME", "model": "gpt-6.1-sol", "reasoningEffort": "max", "codex": "$(codex --version 2>&1 | head -1)",
 "sandbox": "workspace-write", "started": "$START", "ended": "$END", "seconds": $(( $(date +%s) - S )), "exit": $CODE,
 "bundleDigest": "$DIGEST", "promptSha256": "$PROMPT_SHA", "bundleIntactAfter": $INTACT}
JSON
echo "$CODE" > "$D/exit"
