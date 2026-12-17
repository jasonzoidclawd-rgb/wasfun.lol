# wasfun.lol — Agent Rules

The one always-on rule file for every agent here: Claude Code loads it through
`CLAUDE.md`, Antigravity/agy and Codex read it directly. Keep it short; detail
lives in `docs/agents/` and procedures in skills (`.claude/skills/`, the
project's own ones listed for agy in `.agents/skills.json`).

wasfun.lol (formerly Mayhem Oracle; surviving technical ids are listed in the
brand guard `src/lib/__tests__/brand-identity.test.ts`) is a multilingual ARAM
Mayhem reference site: Next.js 16 PWA (App Router, TypeScript, Tailwind v4,
next-intl, 13 languages) plus an optional Tauri overlay in `overlay/`. The site
uses generated JSON in `public/data/`, scheduled GitHub Actions refreshes and
self-hosted deploys from `main`. "Mayhem" alone is the ARAM Mayhem game
mode, not the brand.

## Priorities (owner decisions 2026-11-15 & 2026-12-06)

Read git and open PRs for progress; never describe a step as done before its PR
has merged.

- **Business priorities** — (1) `/augments/<slug>` and `/champions/<slug>` multilingual
  search pages drive acquisition (Google crawl speed and static caching stay
  sacred: never read request headers/cookies inside static page components);
  (2) **country-segmented AdSense + tiered `Free` / `Member` / `VIP`
  monetization** (`docs/plans/2026-12-06-monetization-and-tiered-plans.md`,
  owner decision 2026-12-06) aims to convert that traffic by market.
  Check [launch readiness and break-even](docs/operations/monetization-launch.zh-TW.md)
  before promising paid features. Use [reconciled revenue and costs](docs/operations/site-behavior-loop.md#profitability)
  to judge results. A merged feature or a gross payment alone cannot establish profit.
- **Monetization targets** (unpaused 2026-12-06). Check the
  [implemented split](docs/agents/data-and-contracts.md#data-ladder--anti-scraping)
  for current coverage and gaps.
  - Market-aware AdSense optimization (viewport/viewability tuning, per-slot
    unit IDs, `CN` GFW ad-suppression + house promo fallback, `/admin/vitals`
    ad yield telemetry).
  - Three-tier `Free` / `Member` / `VIP` ladder: `Free` keeps full SEO
    encyclopedia pages, global WR/PR/letters and S-tier combo teasers; `Member`
    gates ad-free browsing plus advanced web depth (full combos & C-tier traps,
    high-rank bracket splits, pick-round win-rate curves, Pick tracker/reroll
    odds, Following & history) behind `requireActiveEntitlement()`; `VIP`
    unlocks full `wasfun.app` overlay pro features via device linking.
  - **Paddle-only multi-tier billing** (`WASFUN_BILLING_PROVIDER=paddle`) with
    country-segregated payment rails (Paddle localized cards/wallets/KRW/Alipay,
    PPP regional pricing, one-time passes, Email OTP + SHA-256 prepaid redeem
    codes for `CN`/cash markets). **Stripe multi-tier expansion stays frozen**
    (keep existing Stripe tests green, add no new Stripe features).
- **Still paused:** the short-video and creator pipelines; BigQuery calibration
  expansion; new languages (keep the 13 in `src/i18n/locales.json`). When a task
  falls here, say so once and ask; the owner's direct request overrides this.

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
Live state (patch, provider, augments, deployed commit, overlay version) is read
from its source, never from a copy: `docs/agents/data-and-contracts.md`.

## Working Rules

- Think before coding: state the assumptions that matter, name competing
  readings, ask only when the ambiguity changes the implementation.
- Smallest change that meets an observable success criterion; red test first.
  Touch only what the task needs; mention unrelated dead code, don't delete it.
- `git status --short --branch` before editing; keep others' changes.
- Do it now (owner rule 2026-11-18): a step that is needed and that nothing
  blocks gets done in the same session, not listed as a follow-up. Only an
  owner decision, an outside limit (quota, a running job) or a step that needs
  approval (production change outside the normal pipeline, deletion, secrets,
  money) may wait; say which one it is.
- Leave a test, fresh state or a one-line handoff behind, not a new doc. A new
  doc under `docs/handoffs|plans|design|operations|pipeline` needs a row in
  `docs/README.md`. Verify handoffs and plans against code and the indexed owner decisions.
- Ask the owner before changing the public/member ladder, languages,
  entitlement or trial semantics, public data surfaces, compliance-sensitive
  overlay behavior, or starting paused work.

## Claims about correctness (owner rule 2026-11-17)

1. Every percentage, count or "done" says what was counted and how it was
   checked. Output coverage (a number came out) is not correctness.
2. Label each computed game number as one of: measured in game, two
   independent implementations agree, matched an official source (Riot's notes,
   or a value or whole formula Riot's live game files state for that patch),
   unverified (ours only). A game-file value is Riot's own number, not ours
   (owner 2026-12-17). What the files do not state stays unverified or a named
   gap: how values stack or combine, what triggers or crits, what counts as a
   damage type, our names for unnamed `{hash}` fields or stat codes, wiki mode
   overrides, PBE values before they ship, and whether the game uses the file
   value. Only "measured in
   game" is "verified".
3. Tests written on the same assumptions as the code are not verification.
4. When a piece is unknown, report a gap; never fill a default.
5. Every number the site or overlay shows traces to its source. When one error
   is found, sweep its whole class before calling it fixed.
6. Controlled Mayhem testing does not exist (owner 2026-12-17): no custom
   Mayhem lobby, no Howling Abyss practice tool, dummies or bots, no way to
   force a champion or augment, and no client or game automation (only
   replay download and recording are allowed). Answer from existing game
   files, telemetry and replays first; when none can settle a claim, keep it
   an open gap naming the reading that would. Never assign the owner to hit a
   specific roll. The Rift Practice Tool covers only pure champion or item
   mechanics with no augment and no Mayhem-only item.

## Hard Rules (the check that enforces each: `docs/agents/rules-enforcement.md`)

- `main` has no branch protection. A green change to web paths can deploy
  automatically. Agents never push to `main` and never merge. Push a `claude/*` branch, open a
  draft PR (the owner presses Ready and merges). Stage explicit paths, never
  `git add -A`. `scripts/agent-hooks/pre-tool-guard.mjs` refuses these for
  Claude and agy.
- Keep every job on the Mini's self-hosted macOS runners. CI routes
  `claude/lead-*` PRs to `wasfun-ci-pr`. Other jobs use `wasfun-ci`.
  Never move a job to GitHub-hosted runners (the Actions budget is spent).
- `public/data/` is generated: never hand-edit; regenerate with its script.
- Disclosure ladder: no member or internal field in public data; member depth
  is server-gated with `requireActiveEntitlement()`.
- Every user-facing string lives in every `messages/<locale>.json`; display
  names resolve through `src/lib/i18n/localized-name.ts`; locale links use
  `@/i18n/navigation`; rates render through `formatDecimal`, never `toFixed`.
- The scoring twins in `src/lib/scoring/` and `overlay/src/scoring/` change
  together (`cross-parity.test.ts` at budget 0).
- Every server surface returning augment statistics checks
  `WASFUN_AUGMENT_STATS` (`src/lib/stats/kill-switch.ts`).
- Overlay: no game automation, hidden-information access or client injection
  without review; the only client write is the item-set list. Overlay changes
  target Windows and macOS together.
- Published text (guides, augment key points, patch labels) follows
  `docs/agents/published-claims.md`.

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
Report every skipped or blocked gate.

## Where the rest lives

- `docs/agents/data-and-contracts.md` — live state, data lanes and providers,
  kill switch, intel, IndexNow, telemetry, disclosure ladder, localization,
  update pipeline, champion pages
- `docs/agents/hosting-and-ci.md` — Mac mini hosting, runners, releases
- `docs/agents/published-claims.md` — guides, key points, patch claims
- `docs/agents/collaboration.md` — scope, multi-agent work, Codex handoffs,
  review gates, shipping separation
- `docs/agents/rules-enforcement.md` — each rule and the check that fails
- `docs/README.md` (doc statuses), `docs/pipeline/lane-contract.md`,
  `docs/operations/`, `GAME_MECHANICS.md`,
  `docs/research/mayhem-knowledge-base.zh-TW.md`,
  `docs/handoffs/overlay-current-state.md`
