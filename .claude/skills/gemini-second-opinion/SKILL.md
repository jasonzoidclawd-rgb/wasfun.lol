---
name: gemini-second-opinion
description: Hand a bounded job to Jason's Google AI Pro (Gemini via the Antigravity CLI `agy` on the Mac mini) as a second, independent model - blind recomputes of Riot data, native-language review of Short scripts, research the cloud can't fetch. Use when a claim needs "two independent implementations agree" or a job would otherwise spend Claude tokens.
---

# Gemini second opinion (Google AI Pro)

Gemini CLI no longer serves AI Pro (Google's page: "Gemini CLI was replaced by Antigravity
CLI on June 18th, 2026"). The command-line route is `agy` (Antigravity CLI) on the Mac mini,
`~/.local/bin/agy`. Jules (`jules`, npm `@google/jules`) is installed there too.

## State to check first

- `agy models` must list Gemini 4 Neon (or Carbon/Argon). On 2026-11-27 the signed-in account
  showed only free-tier models (Hydrogen, 3.8 Flash), so AI Pro was not reachable yet. Logins
  are Jason's: `agy` → `/logout` → `agy` again and sign in with the AI Pro account; `jules login`.
  Never start a login yourself, never read `~/.gemini` / `~/.antigravity` token files.
- Headless needs one interactive login first (Antigravity docs).

## Run it

On the Mini, terminal only (Remote Control or the lead run). When other sessions record or
render video there, no `open`, no GUI, no Chrome. One empty work dir per job holding only
the inputs the job needs:

```bash
mkdir -p /Users/Shared/wasfun-gemini/<date>/<job> && cd "$_"
agy -p "$(cat prompt.txt)" --model gemini-4-neon-high --sandbox \
  --output-format stream-json --print-timeout 30m > run.jsonl
```

Name the tier: `agy models` (1.5.20, 2026-11-30) lists `gemini-4-neon-low|medium|high|xhigh`;
bare `gemini-4-neon` also runs but its output does not say which tier answered. It is headless:
a 2026-11-30 smoke test (`Reply with the single word OK.`) returned in 5.5 s, about 10k tokens
(mostly agy's own system prompt), with no Chrome, Antigravity or Electron process started.
Run `agy` outside Claude's command sandbox (it opens a local port and logs to `~/.gemini`).
`herdr` (`~/.local/bin/herdr`) is a terminal workspace manager, not a Gemini route; under it
`agy` is the same command: a 2026-11-30 run via `herdr pane run` took 5.8 s and the same
10,025 tokens (quota effect unverified: agy printed no quota line either way). Don't start
`herdr server` for a job: it restores Jason's saved layout, relaunches the agents in it, and
rewrites `~/.config/herdr/session.json`.

`--output-format json` for short answers, `--json-schema` to force a shape. Don't use plan
mode (it writes a plan and no answer). Record command, model, wall time and any quota line.
2026-11-27 timings on Hydrogen (High): smoke test 10 s; 10-augment recompute 294 s / 189k
tokens; one 4-language script review 259 s / 138k tokens; no quota message.
Quota on Gemini 4 Neon (High), AI Pro: one Short script + board run took 658 s / 226k tokens
and moved the 5-hour quota from 98% to 32% left (weekly 98% to 81%), so plan about one big
job per 5-hour window.

## What a result counts as

- **Blind recompute** (tooltip numbers, formulas, data findings): give it only Riot's raw
  source URLs (CommunityDragon `<patch>/game/maps/modespecificdata/kiwi.bin.json`, the
  stringtable) and the question, never our code or our numbers. Compare field by field with
  ours afterwards. Only a field-by-field match counts as "two independent implementations
  agree"; it is still not "measured in game". Any `UNRESOLVED` stays a gap.
- **Translation / script review**: an opinion, 未驗證. Riot's localized names for Mayhem
  live in kiwi and the stringtable, not in `cherry-augments.json` (Arena).
- **Research / answers**: a model's answer is not a source. Numbers on the site still trace
  to Riot data or in-game tests.

## What may be sent

Only what the job needs: public Riot/CommunityDragon URLs, public site text, scripts meant
for publishing. No secrets, no personal data, no private repo files unless the job needs
them, and the report names what was sent. Before a match file goes in, strip every player
identifier (Riot ID / game name + tag, PUUID, summoner id, account id) from ALL participants,
Jason's own included: on 2026-11-27 an end-of-game stats file went to Gemini with his Riot ID,
PUUID and summoner id still in it.

## Trial record

2026-11-27 (outputs `/Users/Shared/wasfun-gemini/2026-11-27/`): blind recompute of 10
augments from 16.23 kiwi.bin matched all 19 value slots our tooltips show (base, level range,
stat, coefficient); 7 runtime counters `@fN@` left unresolved as they should be. Ko/en/zh-CN
review of the Fiora Upgrade Death's Dance Short: 60 lines (20 per language), suggestions 未驗證.
