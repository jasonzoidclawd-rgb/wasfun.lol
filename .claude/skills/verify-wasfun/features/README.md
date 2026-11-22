# wasfun.lol verification map

The maintained source for proving what visitors and crawlers see on wasfun.lol. Read this index, then use the feature file as the recipe. The overlay is not here: use the `test-league-augment-overlay` skill.

## Baseline preconditions

- A server started by this run, per SKILL.md Launch, at `http://localhost:$PORT` (never 3300).
- Doctor passes: pid alive, `/robots.txt` and `/zh-TW` answer 200.
- Data is whatever `public/data/` and `data/internal/` hold at this commit. Pick slugs from `public/data/augments.json` (live = `availability.status == "confirmed_live"`) and `public/data/champions.json`.
- No Supabase keys: member, account and billing paths are unreachable, and the map says so where it matters.

## Driving conventions

- English has no prefix (`/augments/…`); every other language does (`/zh-TW/augments/…`). The locale list is `src/i18n/locales.json`.
- Use ids, ARIA attributes and visible text. There are no `data-testid`s.
- Drive with `scripts/drive.mjs`; crawler checks use the repo's `scripts/verify_*.py` with a local base URL.
- Numbers: check one comma-decimal language (`de` or `fr`) whenever a change renders a rate or game value.

## Proof and skip reporting

- Keep the drive's JSON and screenshot; name the feature ID and the entry point with each.
- Label every game number with the repo's four claim labels. A rendered number is not a verified number.
- Report an unreachable path with the command tried and the missing precondition. Never report it as verified through another path.

## Feature entry contract

Each file has an H1, one paragraph, then four H2s in order: `Sub-features`, `How to get to it (user POV)`, `Driving it with drive.mjs`, `Gotchas`.

## Features

- [Augment detail](./augment-detail.md): the page nearly all search clicks land on.
- [Augment list](./augment-list.md): rarity tabs, sort, name filter, row expand.
- [Champion pages](./champion-pages.md): champion detail and the noindexed pick screen.
- [Crawler files](./crawler-files.md): sitemap, robots, canonical, hreflang, JSON-LD, hard 404s.
- [Augment stats switch](./augment-stats-switch.md): `WASFUN_AUGMENT_STATS=off` and the public API.
