# Mode balance evidence (scratch, do not merge)

Collected 2026-12-09 from the Mac mini with curl (read-only; no game client).

## wiki/ (LoL Wiki API, User-Agent wasfunlolBot/1.0)
- module.lua, module.revid: raw `Module:ChampionData/data` (revid 4100521, 2026-12-08T20:23:08Z).
  Holds per-champion `["aram"]` blocks (e.g. Yasuo `total_as = 1.025`). It has no Mayhem block;
  `["ar"]` is another mode.
- mayhem_overrides.wikitext/.revid: section 15 "List of mode overrides" of "ARAM: Mayhem" (revid 4099390, 2026-12-05).
  mayhem_page.wikitext is the whole page.
- wiki_revisions.json: every revision (revid, timestamp, user, comment) of both pages since 2025-07-01
  (module 273, Mayhem page 262).
- aram_page.wikitext (revid 4034990), aram_sections.json, Yasuo/Corki Patch history wikitext.

## riot/ (leagueoflegends.com en-us patch notes 25.05 to 26.24, all HTTP 200)
- <patch>.txt: line 1 = URL + datePublished. Then every h2 whose title contains "ARAM"
  (ARAM Balance Changes, ARAM, ARAM Mayhem, ARAM: Mayhem) in full; ARAM sub-headings inside other h2s;
  and "Mid-Patch Updates" filtered to ARAM/Mayhem lines, ARAM-titled sub-sections, plus the headings above them.
  Champion names in Mayhem sections are plain lines (e.g. "Yasuo") with "- " change lines under them.
- full/<patch>.txt: whole article as text, for grepping what the extract left out
  (a sweep found only intros, bug fixes and custom-game lines outside the extract, no modifier lines).
- summary.json: per patch URL, status, date, h2 list, whether an ARAM: Mayhem h2 exists.
- First patch with an "ARAM Mayhem" h2: 25.21 (2025-10-21). 26.02 has only an "ARAM" h2 (with Mayhem bug fixes).
- Patch file names are zero-padded (26.01 = patch 26.1).

wiki.py and riot.py are the scripts that produced these files.
