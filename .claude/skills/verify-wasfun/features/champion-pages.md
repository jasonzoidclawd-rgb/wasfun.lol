# Champion pages

`/<locale>/champions/<slug>` shows a champion's overview, abilities with Mayhem numbers, its augment table and balance changes. `/<locale>/pick/<slug>` is the pick helper; it must stay out of search.

## Sub-features

- `champ-detail` overview, abilities, augment table and balance sections render in the page language.
- `champ-decimals` ability and base-stat numbers use the reader's decimal mark.
- `champ-404` an unknown champion slug is a real 404.
- `pick-noindex` the pick page carries `robots: noindex, follow` and is absent from the sitemap.

## How to get to it (user POV)

- Header nav "英雄" / "Champions", then a champion.
- A champion link on an augment's restricted list or table.
- `/pick/<slug>` from the champion page's pick link.

## Driving it with drive.mjs

Preconditions: baseline; slugs from `public/data/champions.json` (for example `yasuo`).

- **Detail in a comma language.** `drive.mjs $BASE /de/champions/yasuo $E --text 'main'`. 200, `lang` `de`, h1 is the champion's German name, ability numbers like `0,5` with a comma.
- **404.** `curl -s -o /dev/null -w '%{http_code}' $BASE/champions/zzz-not-real` prints 404.
- **Pick noindex.** `drive.mjs $BASE /pick/yasuo $E`. `robots` is `noindex, follow`; `curl -s $BASE/sitemap.xml` and its shards list no `/pick/` URL.

## Gotchas

- Per-champion augment win rates appear only when the feed's `semantics["augments[].winRate"].status` is `champion-specific`; otherwise the page must not present them as the champion's own.
- Fit scores on the pick screen are member-gated and absent without Supabase.
- `next dev` renders champion pages on demand; static generation problems show only in a production build.
