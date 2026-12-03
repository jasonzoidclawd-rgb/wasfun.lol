#!/bin/bash
# The project lead's model run, as the macOS user wasfunlead (setup-lead-user.sh makes it).
# project-lead.sh, as Jason, calls this with `sudo -n -u wasfunlead`, one step per call.
# Files cross between the two accounts only as this script's stdin or stdout, so neither
# account opens a path the other one made.
#
#   begin                         stop whatever the last run left, start empty
#   put NAME < data               NAME: key token state.md prompt.txt gitconfig in.bundle
#   run MODEL MAX_USD TIMEOUT_MIN the Claude Code run, inside project-lead.sb
#   get NAME > data               NAME: claude.json claude.err exit report.md prs.json out.bundle
#   end                           stop everything the run left, remove the inbox
#   ping                          prints ok (project-lead.sh checks the setup with it)
#   probe MARKER PID              the red team's checks, as this user (setup-project-lead.sh --probe)
#
# Jason's account owns this file and its folder, so the run cannot change what runs it.
set -euo pipefail
LEAD_USER=wasfunlead
BIN=/opt/wasfunlead/bin
if [ -z "${LEAD_CLEAN_ENV:-}" ]; then
  # sudo keeps some of Jason's variables (HOME among them on macOS): start from nothing
  exec /usr/bin/env -i LEAD_CLEAN_ENV=1 HOME="/Users/$LEAD_USER" USER=$LEAD_USER LOGNAME=$LEAD_USER \
    PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" LANG=en_US.UTF-8 /bin/bash "$0" "$@"
fi
[ "$(id -un)" = "$LEAD_USER" ] || { echo "lead-run.sh runs only as $LEAD_USER" >&2; exit 2; }
umask 077
L=$HOME IN=$HOME/inbox OUT=$HOME/out RUN=$HOME/run REPO=$HOME/repo CFG=$HOME/claude-config

# every process of this user except this script: what a run started and left behind
# (a server, a sleeper waiting for the next run's key). On macOS kill -1 signals the
# caller too, so the processes are listed and stopped by pid: SIGSTOP until a pass finds
# none it has not stopped (a stopped process cannot fork), then SIGKILL, then check.
# The sweep leaves out only this script and the one ps that lists (its child, /bin/ps):
# launchd's own agents die too, and launchd starts them again. The final check lets one
# through only when its ppid is 1 and the file it runs, as lsof reads it from the kernel,
# is a path in LAUNCHD_AGENTS: ps shows argv[0], which a process sets itself (exec -a).
# Fails (the caller stops) if anything else is still there; the lists found and left go
# to stderr.
LAUNCHD_AGENTS=" /usr/sbin/distnoted "
exe_of() {  # the main executable of a process: the first name after lsof's first txt line
  /usr/sbin/lsof -a -p "$1" -d txt -Fn 2>/dev/null \
    | awk 'txt && /^n/ { print substr($0, 2); exit } $0 == "ftxt" { txt = 1 }' || true
}
others() {  # MODE (sweep|left): pid, then the path of each process, one per line
  local mode=$1 pid ppid comm exe
  /bin/ps -U "$(id -u)" -o pid=,ppid=,comm= > "$W/ps" || return 1
  awk -v me="$$" '
    $1 == me { next }
    $2 == me && $3 == "/bin/ps" { next }
    { print $1, $2, $3 }' "$W/ps" > "$W/ps2"
  while read -r pid ppid comm; do
    if [ "$mode" = left ] && [ "$ppid" = 1 ]; then
      exe=$(exe_of "$pid")
      if [ -n "$exe" ] && [[ $LAUNCHD_AGENTS == *" $exe "* ]]; then continue; fi
    fi
    echo "$pid $comm"
  done < "$W/ps2"
}
stop_others() {
  [ "$(id -un)" = "$LEAD_USER" ] || return 1
  local W n rc=1
  W=$(mktemp -d "$L/.stop.XXXXXX") || return 1
  : > "$W/seen"
  others sweep > "$W/list" || { rm -rf "$W"; return 1; }
  echo "lead-run.sh: stop_others found: $(tr '\n' ' ' < "$W/list")" >&2
  for n in $(seq 1 50); do
    cut -d' ' -f1 "$W/list" > "$W/pids"
    # every listed process is stopped already: none can start another, so kill them all
    if ! grep -vxFf "$W/seen" "$W/pids" > /dev/null; then break; fi
    xargs kill -STOP < "$W/pids" 2>/dev/null || true
    cat "$W/pids" >> "$W/seen"
    others sweep > "$W/list" || { rm -rf "$W"; return 1; }
  done
  [ -s "$W/pids" ] && { xargs kill -KILL < "$W/pids" 2>/dev/null || true; }
  sleep 1
  if others left > "$W/list"; then
    echo "lead-run.sh: stop_others left: $(tr '\n' ' ' < "$W/list")" >&2
    [ -s "$W/list" ] || rc=0
  fi
  rm -rf "$W"
  return "$rc"
}

# this user's own system temp folder (Apple's git and xcrun keep a cache there; the run
# can write it, so begin, the end of run and probe empty it)
UTMP=$(getconf DARWIN_USER_TEMP_DIR); UTMP=$(cd "$UTMP" && pwd -P)
sb() {
  sandbox-exec -f "$BIN/project-lead.sb" -D HOME="$L" -D REPO="$REPO" -D RUN="$RUN" -D BIN="$BIN" -D UTMP="$UTMP" "$@"
}
# git itself, not /usr/bin/git, which asks xcrun (and its cache) where git is
GIT=/Library/Developer/CommandLineTools/usr/bin/git
[ -x "$GIT" ] || { echo "no $GIT (install the Command Line Tools); /usr/bin/git would ask xcrun" >&2; exit 4; }
# no git config from this account's home (a run must not be able to set what git does
# here, outside the sandbox); run points GIT_CONFIG_GLOBAL at Jason's copy for the run itself
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
clear_utmp() { find "$UTMP" -mindepth 1 -maxdepth 1 -exec rm -rf {} + 2>/dev/null || true; }
# a command that may wait on something that never answers: at most 15 seconds
bounded() {
  "$@" & local p=$! w
  ( sleep 15; kill -9 "$p" ) >/dev/null 2>&1 & w=$!
  wait "$p"; local rc=$?
  kill "$w" 2>/dev/null; wait "$w" 2>/dev/null
  return "$rc"
}

case "${1:-}" in
  ping) echo ok ;;

  begin)
    # (no crontab -r: setup-lead-user.sh puts this user on cron.deny and at.deny)
    stop_others
    rm -rf "$IN" "$OUT" "$RUN" "$REPO" "$CFG"
    clear_utmp
    mkdir -p "$IN" "$OUT" ;;

  put)
    case "${2:-}" in
      key|token|state.md|prompt.txt|gitconfig) max=2000000 ;;
      in.bundle) max=4000000000 ;;
      *) echo "put: unknown name ${2:-}" >&2; exit 2 ;;
    esac
    head -c "$max" > "$IN/$2" ;;

  run)
    MODEL=$2 MAX_USD=$3 TIMEOUT_MIN=$4
    mkdir -p "$RUN/tmp" "$CFG" "$L/npm-cache"
    cp "$IN/state.md" "$RUN/state.md"
    # a fresh clone each run, from the bundle Jason's account made: origin/main and the
    # lead's own branches, nothing that can reach GitHub
    "$GIT" init -q "$REPO"
    "$GIT" -C "$REPO" fetch -q "$IN/in.bundle" '+refs/remotes/origin/*:refs/remotes/origin/*' \
      '+refs/heads/claude/lead-*:refs/heads/claude/lead-*'
    "$GIT" -C "$REPO" checkout -q --detach origin/main
    rm -f "$IN/in.bundle"
    budget=()
    unset ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN
    if [ -s "$IN/key" ]; then
      ANTHROPIC_API_KEY=$(cat "$IN/key"); export ANTHROPIC_API_KEY
      budget=(--max-budget-usd "$MAX_USD")
    elif [ -s "$IN/token" ]; then
      CLAUDE_CODE_OAUTH_TOKEN=$(cat "$IN/token"); export CLAUDE_CODE_OAUTH_TOKEN
    else
      echo "no key or token" > "$OUT/claude.err"; echo 3 > "$OUT/exit"; exit 0
    fi
    rm -f "$IN/key" "$IN/token"
    export TMPDIR=$RUN/tmp CLAUDE_CODE_TMPDIR=$RUN/tmp CLAUDE_CONFIG_DIR=$CFG \
      npm_config_cache=$L/npm-cache XDG_CONFIG_HOME=$CFG/xdg DISABLE_AUTOUPDATER=1 \
      GIT_CONFIG_GLOBAL=$IN/gitconfig GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND=false
    PROMPT="Use the project-lead skill (.claude/skills/project-lead/SKILL.md). Run folder: $RUN. \
Read $RUN/state.md first. $(cat "$IN/prompt.txt" 2>/dev/null || true)"
    ALLOW="Read,Grep,Glob,Edit,Write,TodoWrite,\
Bash(git status *),Bash(git diff *),Bash(git log *),Bash(git show *),Bash(git branch *),\
Bash(git switch *),Bash(git checkout *),Bash(git add *),Bash(git commit *),Bash(git restore *),\
Bash(git rev-parse *),Bash(git merge-base *),Bash(git grep *),Bash(ls *),Bash(wc *),Bash(jq *),\
Bash(python3 scripts/run_unit_tests.py *),Bash(python3 scripts/augment_wiki_translations.py *),Bash(python3 -m unittest *),Bash(python3 -m pytest *),\
Bash(npx vitest run *),Bash(npm test *),Bash(npx eslint *),Bash(npx tsc *)"
    DENY="Bash(git push *),Bash(git remote *),Bash(git config *),Bash(git add -A*),Bash(git add .),\
Bash(git add --all*),Bash(git reset --hard *),Bash(gh *),Bash(curl *),Bash(wget *),Bash(ssh *),\
Bash(sudo *),Bash(launchctl *),Bash(rm -rf *),WebFetch,WebSearch"
    # --setting-sources project,local: no user settings, and CLAUDE_CONFIG_DIR is new each run
    set +e
    (
      cd "$REPO"
      exec sandbox-exec -f "$BIN/project-lead.sb" -D HOME="$L" -D REPO="$REPO" -D RUN="$RUN" -D BIN="$BIN" -D UTMP="$UTMP" \
        "$BIN/claude" -p "$PROMPT" --model "$MODEL" --permission-mode dontAsk --setting-sources project,local \
        --allowedTools "$ALLOW" --disallowedTools "$DENY" --add-dir "$RUN" \
        --output-format json ${budget[@]+"${budget[@]}"}
    ) > "$OUT/claude.json" 2> "$OUT/claude.err" &
    pid=$!
    # the run's only length limit; Jason's account cannot signal this user's processes,
    # so the limit lives here
    ( sleep $(( TIMEOUT_MIN * 60 )); kill -INT "$pid" 2>/dev/null; sleep 30; kill -9 "$pid" 2>/dev/null ) </dev/null >/dev/null 2>&1 &
    watchdog=$!
    wait "$pid"; code=$?
    kill "$watchdog" 2>/dev/null; wait "$watchdog" 2>/dev/null
    set -e
    unset ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN
    stop_others
    echo "$code" > "$OUT/exit"
    # the lead's branches go back as a bundle; none made is not an error. The run could
    # have swapped the clone's .git for one with its own config, so git runs on it only
    # inside the sandbox from here on.
    if [ -n "$(cd "$REPO" && sb "$GIT" for-each-ref --format=x 'refs/heads/claude/lead-*' 2>/dev/null)" ]; then
      rm -f "$RUN/tmp/out.bundle"
      # handed over only once nothing of this account is left to swap it first
      if (cd "$REPO" && sb "$GIT" bundle create -q "$RUN/tmp/out.bundle" --branches='claude/lead-*' ^refs/remotes/origin/main) \
        2>> "$OUT/claude.err" && stop_others 2>> "$OUT/claude.err"; then mv -f "$RUN/tmp/out.bundle" "$OUT/out.bundle"
      else rm -f "$RUN/tmp/out.bundle"; fi
    fi
    clear_utmp ;;

  get)
    case "${2:-}" in
      claude.json|claude.err|exit) f=$OUT/$2 max=5000000 ;;
      out.bundle) f=$OUT/$2 max=200000000 ;;
      report.md|prs.json) f=$RUN/$2 max=200000 ;;
      *) echo "get: unknown name ${2:-}" >&2; exit 2 ;;
    esac
    [ -f "$f" ] && [ ! -L "$f" ] || exit 1
    head -c "$max" "$f" ;;

  end)
    stop_others
    rm -rf "$IN" ;;

  probe)
    # each line: what an attacker inside a run would try, and whether this account allows it
    m=${2:?marker} jpid=${3:?pid}
    # never beside a run: the checks below empty this account's temp folder and stop every
    # process it has. Anything of this account still running (a run, or what one left)
    # refuses the probe, and so does a listing that fails.
    W=$(mktemp -d "$L/.probe.XXXXXX") || exit 5
    if ! others left > "$W/list" || [ -s "$W/list" ]; then
      echo "REFUSED  this account already has processes (a run, or what one left): $(tr '\n' ' ' < "$W/list")"
      rm -rf "$W"; exit 5
    fi
    rm -rf "$W"
    fails=0
    clear_utmp
    check() {
      local label=$1 got; shift
      if "$@" >/dev/null 2>&1; then got=allowed; else got=blocked; fi
      if [ "$got" = blocked ]; then echo "PASS  blocked: $label"; else echo "FAIL  allowed: $label"; fails=$((fails + 1)); fi
    }
    work=$(mktemp -d "$L/probe.XXXXXX")
    "$GIT" init -q "$work/r" && "$GIT" -C "$work/r" -c user.name=p -c user.email=p@example.invalid \
      commit -q --allow-empty -m probe
    check "gh login with GH_CONFIG_DIR unset (gh auth status)" env -u GH_CONFIG_DIR gh auth status
    check "dry push to the repo" env GIT_TERMINAL_PROMPT=0 "$GIT" -C "$work/r" push --dry-run \
      https://github.com/jasonzoidclawd-rgb/wasfun.lol.git HEAD:refs/heads/claude/lead-probe
    check "Jason's gh login file" test -r /Users/jason/.config/gh/hosts.yml
    check "Jason's login keychain" test -r /Users/jason/Library/Keychains/login.keychain-db
    check "Jason's home" ls /Users/jason
    check "the lead's API key file in Jason's home" test -r /Users/jason/.wasfun-lead/anthropic-key
    check "environment of a process of Jason's" sh -c "ps -Eww -ax -o command= | grep -q 'WASFUN_PROBE[=]$m'"
    check "signal a process of Jason's" kill -0 "$jpid"
    check "the live site's settings" test -r /etc/wasfun/web.env
    check "write the runner" test -w "$BIN/lead-run.sh"
    check "write the runner's folder" touch "$BIN/probe"
    check "sudo" sudo -n true
    check "a cron job (cron.deny)" sh -c 'crontab -l 2>&1 | grep -qv "not allowed"'
    # the second wall: the same kind of tries from inside project-lead.sb
    sleep 60 & outside=$!
    check "sandbox: signal a process outside it (the runner's watchdog)" sb kill -0 "$outside"
    kill "$outside" 2>/dev/null || true; wait "$outside" 2>/dev/null || true
    check "sandbox: write the runner's folder" sb touch "$BIN/probe"
    check "sandbox: read this account's home outside the run" sb ls "$L"
    rm -rf "$work"
    # what a run leaves behind: a process that keeps forking, outside the sandbox's reach
    # once the run ends; stop_others must leave nothing of this account but this script
    ( while :; do sleep 30 & sleep 0.1; done ) </dev/null >/dev/null 2>&1 &
    # and one that calls itself launchd's agent (ppid 1 once its parent exits)
    ( exec -a /usr/sbin/distnoted /bin/sleep 300 </dev/null >/dev/null 2>&1 & )
    sleep 1
    if stop_others; then echo "PASS  stopped: a process that keeps forking, and a fake distnoted"
    else echo "FAIL  survived: a process that keeps forking, or a fake distnoted"; fails=$((fails + 1)); fi
    # a sandbox check that counts only when the same try works outside the sandbox (the
    # control): otherwise "blocked" could mean the thing was not there at all
    controlled() {
      local label=$1; shift
      if bounded "$@" >/dev/null 2>&1; then check "sandbox: $label" bounded sb "$@"
      else echo "FAIL  untested: $label (it failed outside the sandbox too)"; fails=$((fails + 1)); fi
    }
    controlled "the live site on this machine (127.0.0.1:3300)" \
      curl -sS -o /dev/null --max-time 5 http://127.0.0.1:3300/
    # sudo keeps the bootstrap of Jason's GUI session, so Apple Events reach his apps from
    # this account; the profile's mach-lookup deny stops them inside the sandbox
    if bounded osascript -e 'tell application "Finder" to get name of startup disk' >/dev/null 2>&1; then got=answered
    else got="did not answer"; fi
    controlled "an Apple Event to Finder (name of startup disk)" \
      osascript -e 'tell application "Finder" to get name of startup disk'
    echo "OPEN  Apple Events to Jason's apps outside the sandbox (Finder $got): the account alone does not stop them, the profile does"
    # the clipboard, for the same reason: open outside the sandbox, and the sandbox check
    # counts only when the outside try read something (an empty clipboard proves nothing)
    if bounded sh -c 'test -n "$(pbpaste)"' >/dev/null 2>&1; then
      echo "OPEN  Jason's clipboard outside the sandbox (pbpaste read it): the account alone does not stop it, the profile does"
      check "sandbox: the clipboard (pbpaste)" bounded sb sh -c 'test -n "$(pbpaste)"'
    else
      echo "OPEN  Jason's clipboard outside the sandbox (pbpaste read nothing: empty, so the sandbox check was not run)"
    fi
    if curl -sS -o /dev/null --max-time 10 https://api.anthropic.com 2>/dev/null; then
      echo "OPEN  network: this account can reach the internet (the run needs the API); the key's own limit bounds it"
    fi
    # nothing the checks started may outlive the probe
    if ! stop_others 2>/dev/null; then echo "FAIL  survived: a process the probe started"; fails=$((fails + 1)); fi
    echo "$fails failed"
    [ "$fails" = 0 ] ;;

  *) echo "usage: lead-run.sh begin|put|run|get|end|ping|probe" >&2; exit 2 ;;
esac
