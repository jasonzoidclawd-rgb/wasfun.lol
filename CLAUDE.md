# wasfun.lol — Project Context

wasfun.lol (formerly Mayhem Oracle; surviving technical ids are listed in the
brand guard `src/lib/__tests__/brand-identity.test.ts`) is a multilingual ARAM
Mayhem reference site: Next.js 16 PWA (App Router, TypeScript, Tailwind v4,
next-intl, 13 languages) plus an optional Tauri overlay in `overlay/`. $0
architecture: generated JSON in `public/data/`, scheduled GitHub Actions
refresh, self-hosted deploy from `main`. "Mayhem" alone is the ARAM Mayhem game
mode, not the brand.

## Priorities (owner decision 2026-11-15)

The owner approved the profit plan
(https://claude.ai/artifact/C1mPkpiFW9ybR8Rs2Lzfdp) and chose to do its five
steps in order. This section records the decision; read git and open PRs for
progress, and never describe a step as done before its PR has merged.

- **What earns:** the site is a multilingual augment encyclopedia. Nearly all
  search clicks land on `/augments/<slug>`, and searchers ask how an augment
  works and what to build, not win rates. Judge new work by whether it brings
  search visitors to those pages; Google crawl speed and caching are the
  bottleneck, not content.
- **The five steps:** (1) Googlebot gets fast, cached pages (fewer publishes
  and full cache purges, cacheable English pages, static champion pages);
  (2) `/pick/<champion>` pages are noindexed and leave the sitemap; (3) ads are
  switched on once with the owner's ad unit ID, then no more ad work;
  (4) pause the work below; (5) `WASFUN_AUGMENT_STATS=off` also turns off the
  overlay's tiers and teammate scores.
- **Paused (step 4):** new overlay features (bug fixes and releases continue);
  membership, Stripe, VIP, `/plans` and device linking (stay flag-off, don't
  delete); the short-video and creator pipelines; BigQuery and model work. Not
  planned: new languages, or Riot registration before the site has about
  10,000 visitors a month. When a task falls here, say so once and ask; the
  owner's direct request overrides this list.

## Source of Truth

Highest wins; a lower level never overrides a higher one:

1. Current executable code, generated state, migrations, workflows, tests
2. Explicit current owner decisions not superseded
3. Explicit canonical product/design contracts
4. Dated operational handoffs verified against the current repo
5. Plans, research, reviews

Production is not the spec (a canonical design can be ahead of it). A filename
("current", "ready", "baseline") grants no authority. Every doc's status is in
`docs/README.md`; history lives in git, not in the tree.

## Live State

Read it from the source, never from a copy here: data commits come from CI, so
a checked-in snapshot only drifts.

- Game / statistics patch and live provider: `public/data/pipeline-status.json`
  (`structural.patch`, `statistics.patch`, `statistics.augment_stats.provider`)
- Live / known augments: `public/data/augments.json` (live =
  `availability.status == "confirmed_live"`; known = every row)
- Deployed web commit: `https://wasfun.lol/.well-known/wasfun-release.txt`
  (line 1 = commit, line 3 = host)
- Released overlay version: the latest `latest.json` in
  `jasonzoidclawd-rgb/wasfun.lol-releases`; `tauri.conf.json`'s version is only
  a floor (`overlay/scripts/release-plan.mjs`)
- Test count: `npm test` · latest tag: `git describe --tags --abbrev=0`

## Hosting, CI, Releases

- Production runs on the Mac mini behind a Cloudflare Tunnel (`deploy/mac-mini/`,
  runbook `docs/operations/mac-mini-hosting.md`): a launchd loop checks `main`
  every 5 minutes and rebuilds only when a web path changed and a commit is green (the head, else the newest green one on main)
  (`ci.yml` or a data publisher recorded it: `deploy/mac-mini/mark-ci-green.sh`;
  a forced deploy skips the wait). Vercel is not used
  (account blocked 2026-11-07). The Cloudflare cache rule text lives in
  `docs/operations/oracle-cloud.md`; RSC payloads are never cached (Cloudflare
  ignores `Vary`).
- Every workflow runs on self-hosted runners on the same Mini
  (`[self-hosted, macOS, wasfun-ci]`, user `ci`; `docs/operations/mac-ci-runner.md`).
  The Actions budget is spent: never move a job to GitHub-hosted runners. Mini
  off means jobs queue and nothing refreshes or deploys.
- Overlay changes target Windows and macOS together. `overlay-builds.yml` builds
  both on the Mini (Windows cross-compiled with cargo-xwin) and copies PR test
  builds to `/Users/Shared/wasfun-test-builds/pr-<n>/`. Players get merged
  overlay code only from the next Actions → Release Overlay run.
- `main` has no branch protection and every green push ships to production: change it
  only by merging a PR with green CI (AGENTS.md "Update Pipeline Is Product
  Infrastructure").

## Working Rules

- Inspect current data and behavior before choosing a fix; the repo is the
  source of truth, so don't restate what it can tell you.
- Smallest change that meets an observable success criterion; red test first.
- PRs open as drafts (the owner presses Ready). Stage explicit paths, never
  `git add -A`.
- Leave a test, fresh state or a one-line handoff behind, not a new doc. A new
  doc under `docs/handoffs|plans|design|operations|pipeline` needs a row in
  `docs/README.md` (`docs-lifecycle.test.ts`).
- Agent rules (ladder, localization, pipeline, review gates, Codex handoffs):
  `AGENTS.md`.
- Do it now (owner rule 2026-11-18): a step that is needed and that nothing
  blocks gets done in the same session, not listed as a follow-up or left for
  a later run. Only an owner decision, an outside limit (quota, a running
  job) or a step that needs approval (production change outside the normal
  pipeline, deletion, secrets, money) may wait; say which one it is.

### Claims about correctness (owner rule 2026-11-17)

1. Every percentage, count or "done" says what was counted and how it was
   checked. Output coverage (a number came out) is not correctness.
2. Label each computed game number as one of: measured in game, two
   independent implementations agree, matched an official source (Riot notes),
   unverified (ours only). Only "measured in game" is "verified".
3. Tests written on the same assumptions as the code are not verification.
4. When a piece is unknown, report a gap; never fill a default.
5. Every number the site or overlay shows traces to its source. When one error
   is found, sweep its whole class before calling it fixed.

## Data and Statistics

- `npm run update-data` runs `scripts/update-data.sh` (lanes and their failure
  policy: `docs/pipeline/lane-contract.md`). `update-data.yml` runs once a day at
  22:00 UTC (06:00 Taipei); `patch-watch.yml` starts it early when
  Riot's notes, CommunityDragon latest or ARAMKit move. The workflow runs the
  full test suite before it pushes, so one failing test silently blocks every
  publish: when data looks stale, check the latest Update Data run first.
- Statistics providers, in order: ARAMKit, the AramHex gap lane (only while
  ARAMKit lacks Riot's structural patch), ARAMGG, then the arammayhem scrape
  (only before any provider has promoted). Whole feeds, never mixed. Each
  lane's rights reading (`rights.basis` in its contract script) is an
  owner-accepted risk, not a licence. Details: lane contract, "Statistics
  providers".
- A provider's per-champion augment win rate is the champion's own only when
  the feed's `semantics["augments[].winRate"].status` is `"champion-specific"`;
  otherwise it is the global rate and must never be shown as the champion's.
- Kill switch: `WASFUN_AUGMENT_STATS=off` removes every augment statistic from
  pages, payloads and APIs after the next deploy (`src/lib/stats/kill-switch.ts`).
  Every server surface that returns augment statistics must check it; prove it
  with `scripts/verify_kill_switch.py --expect off` against a build.
  `WASFUN_TEAMMATE_SCORES=off` stops the overlay's teammate score lookup;
  `withheld` in `/api/overlay/data` tells overlays from 0.3.8 on to clear tiers
  and win rates (augment stats off) or skip teammate scores. On the Mini both
  live in `/etc/wasfun/web.env`; then force a rebuild with
  `sudo touch /opt/wasfun/state/force && sudo launchctl kickstart system/lol.wasfun.deploy`
  (NEXT_PUBLIC values and prerendered pages are baked in at build time).
- Intel (stage 2 + 3 of the 2026-11-18 intel pipeline): the `intel` lane writes
  `data/internal/undocumented-changes.json` (augment file changes joined with what
  Riot's Mayhem section said; labels the patch page "Riot 公告沒寫") and
  `data/internal/intel-ledger.json` (creator claims + knowledge base §8 + those
  changes, one of the four labels each, derived from sources, never by hand).
  `python3 scripts/intel_ledger.py report` prints the counts and the in-game test queue.
- IndexNow: the 23:30 UTC `verify-live-seo.yml` run, after the live checks pass,
  sends guides and patch notes whose text changed, and data pages only in the
  days after a game patch, at most 2,000 a day (`scripts/indexnow_submit.py`;
  repository variable `WASFUN_INDEXNOW=off` stops it).
- Overlay match telemetry: `/api/telemetry/upload` stores each batch in R2 with
  a Supabase receipt, then drains it into Supabase `telemetry_matches` /
  `telemetry_participants` / `telemetry_round_choices` (`src/lib/telemetry/drain.ts`).

## Contracts

- `public/data/` is generated: never hand-edit. `scripts/update-data.sh` owns
  the snapshot/restore of curated fields.
- Disclosure ladder: public (`public/data/`, `/api/v1`) < member (server-gated
  via `requireActiveEntitlement`) < internal (`data/internal/`, calibration,
  model, telemetry). Enforced by `export_public_catalog.py` +
  `public-data-boundary.test.ts`. Augment win/pick rates across all champions
  render on public pages (owner decision 2026-09-27) via
  `src/lib/augments/broadcast-stats.ts`, never in `public/data/`; synergy stays
  member-gated. A champion's own augment win rates by pick, its full augment
  table and the provider's champion profile are public on champion pages
  (owner decision 2026-10-13; `src/lib/augments/pick-stages.ts`,
  `src/lib/champions/champion-stats-detail.ts`). Details: AGENTS.md "Data
  Ladder".
- Locales: the registry is `src/i18n/locales.json` (read by `src/i18n/locales.ts`
  and `scripts/locale_registry.py`; `routing.locales` must match it,
  `locale-registry.test.ts`). Every user-facing string lives in every
  `messages/<locale>.json` (`i18n-messages.test.ts`). Internal locale-routed
  links use `@/i18n/navigation`, not `next/link`. Display names resolve through
  `src/lib/i18n/localized-name.ts`; a raw `.name`/`.description` render or a
  hardcoded `en_US` in a shared path is a bug (AGENTS.md "Localization").
- Web ↔ overlay scoring parity: the cross-parity suite at budget 0 is the
  contract (`src/lib/__tests__/cross-parity.test.ts`). The scoring twins in
  `src/lib/scoring/` and `overlay/src/scoring/` differ only by their types
  import path: edit both sides together.
- 26.12 removed augment sets/traits; historical `set` labels never affect
  scoring. Augment `type` = ability / quest / standalone.
- Website presentation follows `docs/design/2026-09-27-prototype-baseline-red-team.md`;
  Champion Overview drift is pinned by `champion-overview-prototype.test.ts`.
- Overlay work is compliance-sensitive: no game automation, hidden-information
  access or client injection without explicit review. The only client write is
  the item-set list (`lcu.rs` `the_only_client_write_is_the_item_set_list`).

## Published Claims

- Guides (`src/content/guides/`) follow GUIDE_RULES (`src/lib/guides/catalog.ts`,
  pinned by `guides.test.ts`): only facts sourced from Riot's text, the data
  feeds or a watched clip; what can't be sourced is left out, not hedged; never
  mention the owner, the pipeline or how the text was checked.
- Augment key points (`src/lib/augments/augment-guides.json`) carry a `basis` per
  point: the Riot values, Riot tooltip fragments and wiki sentences it rests on.
  A point hides when one moves; Update Data's `guide-drift` issue says what moved
  and which point it hid (`scripts/guide_drift.ts`). Add a basis to new entries.
- Buff/nerf and number-change claims come from diffing CommunityDragon raw values
  and formulas (`docs/operations/patch-day-checklist.zh-TW.md` step 2a).
- An augment's patch label is the patch it went live in; never write "removed"
  unless Riot's notes list it.
- Rendered rates go through `formatDecimal` (`src/lib/i18n/format-decimal.ts`),
  never `toFixed`, so each language gets its own decimal mark.

## Verification

```bash
npm test
npx eslint src scripts
npm run build
(cd overlay && npm run build)
```

Scope lint to `src scripts` (bare `npm run lint` crawls `.worktrees/*/.next`).
Rust changes also need a release build plus a binary timestamp check;
`cargo check` alone is insufficient:

```bash
cd overlay && npx tauri build 2>&1 | tail -5
stat -f "%Sm %N" src-tauri/target/release/wasfun-overlay
```

On the Mini, when command output is evidence, use absolute tool paths
(`/usr/bin/diff`, `/usr/bin/grep`, `/usr/bin/wc`): the rtk shell hook has
returned wrong results for bare `diff` / `ls` / `find`.

## pstack (owner request 2026-11-22)

Lauren Tan's pstack (MIT) is vendored into `.claude/` at the commit in
`.claude/pstack.lock`; update it only with `bash scripts/vendor_pstack.sh
<commit>`, never by hand. Start rigorous work with `/poteto-mode`; read
`.claude/docs/harness/claude-code.md` once per session for the Cursor→Claude
name map. Here names have no `pstack:` prefix (`/poteto-mode`, subagent
`poteto-agent`), and the model roles are `.claude/rules/pstack-models.md`.
Where pstack and this file differ, this file wins:

- PRs are drafts and agents never merge: a merge to `main` deploys. Skip the
  Shipping and Autopilot-full playbooks; Autopilot-stack and Babysit are fine.
- Claims use the four labels above, not pstack's measured/inferred/guess.
- Replies to Jason are short zh-TW. Cursor-only steps (Bugbot, Automations,
  `/deslop`, `control-ui`) are skipped with pstack's one-line note.
- Prove web changes with `verify-wasfun`, the overlay with
  `test-league-augment-overlay`. When a rule is broken twice, run `/correct`
  and update AGENTS.md "Rules and what enforces them".

## Pointers

- `AGENTS.md` — agent rules · `docs/README.md` — doc index and statuses
- `docs/pipeline/lane-contract.md` — data lanes, providers, feeds
- `docs/operations/` — hosting, CI runner, patch-day checklist (zh-TW), signing, Store
- `docs/handoffs/overlay-current-state.md` — overlay auth, collector, item sets, compliance; verify against code
- `GAME_MECHANICS.md` — selection mechanics; patch-specific sections are dated
- `docs/research/mayhem-knowledge-base.zh-TW.md` — sourced game facts and the open verification list
- `.claude/skills/` — slice-contract, test-league-augment-overlay, creator-distill, shorts-cut, verify-wasfun, code-mode (MCP tools from sandboxed code, `mcp/`), project-lead (the Mini's headless lead run, `deploy/mac-mini/setup-project-lead.sh`), plus pstack's skills
- `.claude/skills/shorts-cut/taste.md` — Jason's current Shorts editing taste (his words, dated); overrides older rules in `docs/shorts/`
