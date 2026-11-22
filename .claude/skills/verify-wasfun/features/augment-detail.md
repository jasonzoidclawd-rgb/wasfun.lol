# Augment detail

A visitor who searched an augment's name lands on `/<locale>/augments/<slug>` and reads what it does, who should take it, how it changed by patch, and how strong it is.

## Sub-features

- `aug-title` the single `<h1>` is the augment's name in the page language; title and canonical match the locale.
- `aug-effect` the effect text from Riot's game text, with numbers in the reader's decimal mark.
- `aug-advice` the reviewed guide block (who should take it, key points, pick timing), when one exists.
- `aug-changes` per-patch change cards and the patch summary.
- `aug-grade` grade and rates across all champions (hidden when the stats switch is off or games are too few).
- `aug-restricted` "N champions only" plus a linked champion list for restricted augments.
- `aug-404` an unknown slug is a real 404.

## How to get to it (user POV)

- A search result or a shared link to `/<locale>/augments/<slug>`.
- The augment list row's name link, or the tier list.
- The site search box in the header.

## Driving it with drive.mjs

Preconditions: baseline; a live slug with a guide, for example `weapon-of-destiny`.

- **Title and effect (zh-TW).** `drive.mjs $BASE /zh-TW/augments/weapon-of-destiny $E --text 'section[aria-labelledby="augment-effect"]' --text '#augment-pick-advice'`. Status 200, `lang` `zh-TW`, one h1 `命定武器`, canonical `https://wasfun.lol/zh-TW/augments/weapon-of-destiny`, effect section text non-empty.
- **Decimal mark.** `curl -s $BASE/de/augments/weapon-of-destiny`, strip tags, and find rates: they read `52,6 %`, never `52.6`. German groups counts with a point (`1.095.462 Spiele`), so judge a point by its context.
- **Changes.** `--text '#augment-changes'` (or `#patch-summary-heading`): cards name the patch the change went live in.
- **Restricted list.** Pick a slug whose row in `public/data/augments.json` lists champions; the page shows the count line and one link per champion to `/<locale>/champions/<slug>`.
- **404.** `curl -s -o /dev/null -w '%{http_code}' $BASE/augments/zzz-not-real` prints 404.

## Gotchas

- `#augment-effect` and `#augment-grade` are headings; read the body from `section[aria-labelledby="augment-effect"]`. Latin-script h1s come back upper-cased (CSS), so compare case-insensitively.

- The guide block is bound to a hash of the English wiki text. When Riot's text changes, the block hides itself until re-reviewed: a missing `#augment-pick-advice` is not by itself a bug.
- Only `PRERENDERED_LOCALES` (`src/i18n/locales.ts`) are built ahead; other languages render on first visit, so the first hit is slow.
- Removed or legacy augments render a short note with no grade, stats or ad slot, by design.
- Rates come from the internal statistics feed at build time. In a checkout without `data/internal/` feeds the grade block shows "—".
