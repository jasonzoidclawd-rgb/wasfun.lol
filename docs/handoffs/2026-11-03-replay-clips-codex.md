# Codex handoff: record combo clips from local LoL replays (Mac mini)

Owner: Jason. Goal: 30-40 s vertical combo clips (騷套路 shorts) from Jason's own .rofl replays. Run on the Mac mini, in the background, without touching mouse/keyboard/screen.

## Code
- Branch `claude/project-thread-e8aoye` (draft PR #276): `scripts/replay_clips.py` + `scripts/test_replay_clips.py`.
- Use a scratch worktree: `git -C ~/Desktop/wasfun.lol fetch origin claude/project-thread-e8aoye && git -C ~/Desktop/wasfun.lol worktree add /tmp/wasfun-replays origin/claude/project-thread-e8aoye`.
- Tests: `cd scripts && python3 -m unittest test_replay_clips test_lcu_crawler`.

## Steps
1. FIRST: check `game.cfg` (in the LoL install `Config/`): a previous session may have started editing it. If a `.wasfun-backup` exists or `WindowMode/Width/Height` look changed, restore Jason's originals.
2. Replay folder: `~/Documents/League of Legends/Replays` (or LCU `GET /lol-replays/v1/rofls/path`). Read each .rofl header JSON (gameVersion, gameLength, statsJson). Jason = logged-in summoner (`/lol-summoner/v1/current-summoner`). Only replays whose gameVersion matches the client play (26.21 until Nov 5 Taipei).
3. `python3 scripts/replay_clips.py probe`.
4. Backup game.cfg, set `[General] WindowMode=1, Width=1280, Height=720, EnableReplayApi=1`. Restore ALL original values afterwards, even on failure.
5. Launch via LCU only: `POST /lol-replays/v1/rofls/{gameId}/watch` body `{"componentType":"replay"}`. Never click.
6. `record --game <id> --champion <slug> --dry-run`, then real. Timeline: script expects the crawler DB; if missing, get it from LCU `/lol-match-history/v1/game-timelines/{gameId}` and patch the script (send the diff back to the PR).
7. Recording uses Replay API `/replay/recording` (game's own renderer, not screen capture). If clips are black/frozen while the window is behind others, stop and report; don't bring it to front.
8. Quit replay via API, restore game.cfg, `ffprobe` each clip, extract 3 PNG frames each, confirm no player names / chat / scoreboard visible.

## Output
`~/Desktop/wasfun.lol/.shorts-review/replays/<gameId>/clipN.{webm,mp4,png}`. Report: replay list (patch, champion, KDA, augments), clips, problems, script diff.

## Rules
No mouse/keyboard/screenshot control. No pushes to main; push only to `claude/project-thread-e8aoye` if asked. No augment win rates or "take this" advice on screen (owner rule 2026-10-10). Other players' names never appear in clips or reports.
