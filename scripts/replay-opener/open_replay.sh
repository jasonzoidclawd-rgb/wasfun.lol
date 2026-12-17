#!/bin/bash
# Open one League .rofl replay without the client: pick a game folder whose build
# matches the replay and start its game binary with the arguments the client itself
# passes (LeagueClient log "Game args"). Replays only play on their own patch, so a
# replay with no matching folder is refused with its patch named.
#   open_replay.sh <file.rofl>        open it
#   open_replay.sh --check <file.rofl> print the folder it would use, open nothing
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin

check=0
if [ "${1:-}" = "--check" ]; then check=1; shift; fi
rofl="${1:?usage: open_replay.sh [--check] <file.rofl>}"
[ -f "$rofl" ] || { echo "找不到檔案：$rofl" >&2; exit 1; }
[ "$(head -c 4 "$rofl")" = "RIOT" ] || { echo "這不是 LOL 重播檔：$(basename "$rofl")" >&2; exit 1; }

# format 2 header: "RIOT", then a length byte at offset 14 and the build string after it
len=$(od -An -tu1 -j14 -N1 "$rofl" | tr -d ' ')
build=$(dd if="$rofl" bs=1 skip=15 count="$len" 2>/dev/null)   # e.g. 16.24.846.9498
patch=$(echo "$build" | cut -d. -f1-2)

# candidate game folders (each holds Game/ and Config/): the installed game, then copies
folders=("/Applications/League of Legends.app/Contents/LoL")
for d in "$HOME"/wasfun-replay-*/LoL "$HOME"/wasfun-replay-*; do
  [ -d "$d/Game/LeagueofLegends.app" ] && folders+=("$d")
done
folder_build() {
  /usr/libexec/PlistBuddy -c "Print :FileVersion" "$1/Game/LeagueofLegends.app/Contents/Info.plist" 2>/dev/null || true
}
base=""
for d in "${folders[@]}"; do [ "$(folder_build "$d")" = "$build" ] && { base="$d"; break; }; done
if [ -z "$base" ]; then
  for d in "${folders[@]}"; do
    [ "$(folder_build "$d" | cut -d. -f1-2)" = "$patch" ] && { base="$d"; break; }
  done
fi
if [ -z "$base" ]; then
  have=$(for d in "${folders[@]}"; do folder_build "$d" | cut -d. -f1-2; done | sort -u | tr '\n' ' ')
  echo "這個重播是 $patch 版（$build），這台電腦只有 ${have}版的遊戲，打不開。" >&2
  exit 2
fi
if [ "$check" = 1 ]; then echo "$build -> $base ($(folder_build "$base"))"; exit 0; fi

# never start a second game: port 2999 answers while a replay or a live game is open
if pgrep -x LeagueofLegends >/dev/null || lsof -nP -iTCP:2999 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "已經有一個 LOL 遊戲或重播開著，請先關掉它再開。" >&2
  exit 3
fi

region=$(basename "$rofl" .rofl | sed -nE 's/^(.*-)?([A-Z]+[0-9]*)-[0-9]+$/\2/p')
args=("$rofl" "-GameBaseDir=$base")
[ -n "$region" ] && args+=("-Region=$region" "-PlatformID=$region")
args+=("-Locale=zh_TW" "-SkipBuild" "-EnableCrashpad=true" "-UseMetal=1:1")
cd "$base/Game"
nohup "$base/Game/LeagueofLegends.app/Contents/MacOS/LeagueofLegends" "${args[@]}" >/dev/null 2>&1 &
echo "opened $(basename "$rofl") ($build) with $base"
