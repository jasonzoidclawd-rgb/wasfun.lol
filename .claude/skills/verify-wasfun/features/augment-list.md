# Augment list

`/<locale>/augments` lists every known augment with rarity tabs, a sort control, a name filter, and rows that expand to show the effect and recent changes.

## Sub-features

- `list-tabs` rarity tabs and the "not in games" tab; each tab's count equals the rows it shows.
- `list-sort` sort buttons (name always; rates only while stats are on).
- `list-filter` the name filter narrows rows as you type, in the page language.
- `list-expand` a row button toggles `aria-expanded` and shows the effect and change cards.

## How to get to it (user POV)

- Header nav "增幅裝置" / "Augments".
- "← all augments" on an augment detail page.

## Driving it with drive.mjs

Preconditions: baseline.

- **Tabs and expand.** `drive.mjs $BASE /zh-TW/augments $E --click '[role="group"] button[aria-pressed="false"]' --click '.aug-row button[aria-expanded="false"]' --text '[role="group"] button[aria-pressed="true"]' --text '.aug-row' --text '.aug-row button[aria-expanded="true"]'`. The pressed tab's label ends with a number (`稜彩 71` on 2026-11-22) equal to the `.aug-row` count, and the opened row's text includes the effect.
- **Filter.** The input is `input[type="search"][aria-label="依名稱篩選"]` (`bc.filterName` in each `messages/<locale>.json`). drive.mjs does not type yet; for this journey, add a fill step to the helper rather than testing the filter function.

## Gotchas

- Scope row selectors to `.aug-row`: the header's mobile search button also carries `aria-expanded` and is hidden on desktop, so a bare `button[aria-expanded]` click times out.

- With no statistics feed the default sort is name and rate columns show "—".
- `WASFUN_AUGMENT_STATS=off` removes every rate and rate sort; that is the switch working, not a regression.
- Synergy panels in expanded rows are member-only and stay hidden without Supabase.
