---
name: verify-wasfun
description: Drive the wasfun.lol web app (Next.js, 13 languages) the way a visitor or crawler does and capture proof that a page or API behaves. Use before calling any web change done, for pstack's Prove It Works step, or when asked to "verify on the real site". The overlay has its own skill, test-league-augment-overlay.
---

# Verify wasfun.lol

Unit tests here mostly call functions or read source text; none starts the server. This skill is the step that does: launch the real app, check it is worth driving, load the pages a change touches, and keep the evidence. The feature map in `features/` says how to reach and prove each user-facing feature. A proof that drives one convenient entry point is incomplete when the map lists others.

Report each result with the repo's claim labels (CLAUDE.md "Claims about correctness"). A page that renders proves the page renders. It does not prove a game number is right: that is "unverified" until measured in game or matched to Riot's source.

## Launch

The real artifact is a production build. `next dev` is fine for a quick look at one page, but it renders on demand, so prerendering, static params and cache headers differ from production.

```bash
mkdir -p /tmp/wasfun-verify
bash scripts/install-deps.sh                      # npm ci; fast restore on the Mini
npm run build                                     # prebuild fetches icons: needs network
PORT=3311                                         # never 3300: that is production on the Mini
NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 nohup node node_modules/next/dist/bin/next start -H localhost -p $PORT \
  > /tmp/wasfun-verify/next.log 2>&1 & echo $! > /tmp/wasfun-verify/next.pid
```

Quick look instead of a build: `NEXT_TELEMETRY_DISABLED=1 nohup node node_modules/next/dist/bin/next dev --turbopack -H localhost -p $PORT > /tmp/wasfun-verify/next.log 2>&1 & echo $! > /tmp/wasfun-verify/next.pid`.

- Use `-H localhost`, not 127.0.0.1. With 127.0.0.1 the locale middleware rewrite loops and English pages 307 to themselves (`deploy/mac-mini/web-run.sh`).
- On the Mac mini wrap the build: `bash deploy/mac-mini/build-lock.sh /usr/sbin/taskpolicy -b npm run build`. A second build in the same checkout overwrites `.next`, so verify from your own worktree.
- No secrets are needed for public pages. Without Supabase keys, sign-in, account, member and billing routes fail closed; that is expected, not a regression.
- `NEXT_PUBLIC_*` values and the kill switch are baked in at build time. Changing one means a new build, not a restart.

Ready means `curl -fsS http://localhost:$PORT/robots.txt` and `curl -fsS http://localhost:$PORT/zh-TW` both return 200. English lives at `/` with no prefix: `/en` answers 307 to `/`.

## Doctor

Run before the first drive and after anything surprising:

```bash
kill -0 "$(cat /tmp/wasfun-verify/next.pid)" && echo up
curl -s -o /dev/null -w 'robots %{http_code}\n' http://localhost:$PORT/robots.txt
curl -s -o /dev/null -w 'zh-TW %{http_code}\n' http://localhost:$PORT/zh-TW
git rev-parse --short HEAD; cat .next/BUILD_ID 2>/dev/null   # production build only
```

The live site has its own doctor: `curl -s https://wasfun.lol/.well-known/wasfun-release.txt` gives the deployed commit on line 1. It exists only in production releases.

## Drive

`scripts/drive.mjs` loads a page in Chromium and records status, final URL, `<html lang>`, title, robots, canonical, every `<h1>`, how many elements each `--text` selector matched and the first one's text, page errors, and a full-page screenshot. `--click` selectors run in order first, for tab and filter journeys. It exits 1 on a non-2xx status, an empty selector, or a page error.

```bash
E=/tmp/wasfun-verify/evidence-$(date -u +%Y%m%dT%H%M%SZ)
node .claude/skills/verify-wasfun/scripts/drive.mjs http://localhost:$PORT /zh-TW/augments/weapon-of-destiny "$E" \
  --text 'section[aria-labelledby="augment-effect"]' --text '#augment-pick-advice'
```

Playwright is global in the cloud container. On the Mini it is not a site dependency: install it in a scratch folder and point `NODE_PATH` at that `node_modules`.

There are no `data-testid`s. Use ids, ARIA attributes and visible text, as each feature file lists. For crawler-facing checks, the repo's own scripts take a base URL and work against a local server too: `python3 scripts/verify_live_entity_routes.py --base-url http://localhost:$PORT`, `scripts/verify_kill_switch.py --base … --expect off|on`, and after a build `python3 scripts/lint_rendered_html.py --root .next/server/app`. `scripts/verify_live_jsonld.py` works only against `https://wasfun.lol` (absolute URLs in JSON-LD always name production).

## Evidence

Each drive writes `<path>.json` and `<path>.png` under the evidence folder. A proof:

- drives the page a visitor reaches, not a helper function or a test-only route;
- checks the language the change touches, and at least one comma-decimal language (`de`, `fr`) when it renders numbers;
- records the state after the action, not only the first screen;
- names any feature it could not reach and why (no Supabase, no network, no live game).

Link the evidence folder in the reply or PR `## Verification`. Screenshots for a person use device scale 2; the helper's scale-1 shots are for you.

## Cleanup

```bash
kill "$(cat /tmp/wasfun-verify/next.pid)"   # next start takes a few seconds to exit
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:$PORT/robots.txt   # 000 = gone
git checkout -- AGENTS.md   # only if `git status` shows it: `next dev` appends a Next.js block
```

Kill only the pid you started; never `pkill node` (production and CI run on the Mini). Never touch `/opt/wasfun`, launchd jobs or `/etc/wasfun`. Leave the evidence folder. Delete `.next` only in your own worktree.

## Helpers

- `scripts/drive.mjs`: the page driver above.
- Feature map: `features/README.md`. Keep it current with `/maintain-verification-skill`.
