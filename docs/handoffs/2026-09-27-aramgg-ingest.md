# Handoff: aramgg ingest (Broadcast phase 4)

Branch `redesign/broadcast-phase4`, stacked on `brand/wasfun-migration` (#74) →
#73 → #72 → #71. Owner decisions are in
`docs/plans/2026-09-27-broadcast-redesign.md`. The contracts in
`docs/design/2026-09-27-prototype-baseline-red-team.md` apply: the prototype
governs the UI, and the repo contracts govern data, entitlements, i18n, the
kill switch and a11y.

## Blocked on (owner)

- **Network:** allow `data.dtodo.cn` (aramgg's developer API) and `aramgg.com`
  in the Claude environment's network policy. They are not reachable from the
  session that wrote this.
- **Key:** `ARAMGG_API_KEY` in two places: the session environment (for
  development) **and** the GitHub Actions secrets (the cron runs in Actions).
- Still unread: the API documentation, rate limits, credits, and the terms
  for redistributing derived numbers. Read these first and record them here.

## Scope

1. A fetcher next to the current `scripts/scrape_mayhem_stats.py` /
   `scrape_arammayhem.py` that writes the **same internal shapes** the site
   reads today:
   - `data/internal/*`: augment rows with `augmentId`, `winRate`, `pickRate`,
     `availability`;
   - per-champion augment rows **with `games`**;
   - `semantics["augments[].winRate"].status = "champion-own"` only when the
     rates really are per-champion.

   Then `computeSynergy` (Bonferroni, one-sided 95%) and the Synergy panel
   light up with no UI change. Keep `stats-snapshots/` daily, so 24H arrows
   appear on the second day.
2. Never hand-edit `public/data`. The export step derives it, and
   `src/lib/__tests__/public-data-boundary.test.ts` must keep passing:
   augment WR/PR stay out of static catalogs, and synergy stays member-gated.
3. **Refresh:** `.github/workflows/update-data.yml` already runs at 22:00 and
   10:00 UTC. The 10:00 run is labelled a "redundant guard", so make both runs
   real refreshes, and only then let copy say "updated twice daily". Until
   then, freshness shows `meta.json`'s observed date.
4. **Provenance copy:** rewrite `/method` and `/about` (all 5 locales), which
   still name arammayhem.com, and the C29 wording "collected via
   arammayhem.com until our direct feed is live". Do **not** reintroduce
   "Tencent public statistics" unless the API documentation states it.
5. **Kill switch:** after the ingest, run
   `python3 scripts/verify_kill_switch.py --base <build with WASFUN_AUGMENT_STATS=off> --expect off`.
   Its fingerprints come from the feed, so re-run it on the new data.

## Review state of the stack (2026-09-27)

Multi-axis review plus a separate fix verification were posted as comments on
#71, #72 and #73. The items still open for the owner are listed in the #73
comment: C2 residual, C6 deletion runbook, C31, C33, C36, C38, and legal
review of the terms and provenance copy.
