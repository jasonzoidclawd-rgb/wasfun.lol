# Published claims

Moved verbatim from the always-on `CLAUDE.md` / `AGENTS.md` on 2026-12-02 so agents read it on demand; `AGENTS.md` keeps the short form. CURRENT STANDING CONTRACT: same authority as before the move.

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
