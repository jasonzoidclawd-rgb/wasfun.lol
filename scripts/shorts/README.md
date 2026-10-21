# Short-video clips

Vertical 1080x1920 clips for YouTube Shorts, TikTok and Bilibili, made from the site's own data. A clip exists only when the data gives a viewer something real to learn; a candidate with too little text is blocked with the reason, never padded. Deterministic: the same data renders the same video. Nothing here posts anything.

Rules every clip follows (owner decision 2026-10-10): no augment win rates, pick rates, tier letters or "take this" lines; no count of new augments before release day; the closing card carries the Riot disclaimer. The copy rules are enforced by `qa.ts`, not by memory.

## The workflow

```
candidates → plan → render → qa → package → review
```

```bash
npx jiti scripts/shorts/cli.ts candidates                  # what the data supports, with scores and block reasons
npx jiti scripts/shorts/cli.ts pick --max 3                # ids worth making now (news first), one per line
npx jiti scripts/shorts/cli.ts make augment:twin-fire      # all stages into clips/augment-twin-fire/en/
npx jiti scripts/shorts/cli.ts make reword:augment:jeweled-gauntlet --locale zh-TW
npx jiti scripts/shorts/cli.ts make patch:latest
```

Each stage also runs alone (`plan`, `render <dir>`, `qa <dir>`, `package <dir>`), so a person or an agent can redo one step. `make` exits 3 when the candidate is blocked and 1 when QA fails.

| Candidate id | Clip | Source |
| --- | --- | --- |
| `augment:<slug>` | The augment's art in colour, then its own text read along word by word (long sentences cut at their clauses, a short first beat as the headline, the big figures counting up and the art ringing out as each lands, one pip per stack for "up to N" stacks), about 15 s | `augments.json` (live augments) |
| `headliner:all` | "Every Mayhem game gets a Headliner": one coloured card per band with Riot's own rule text, a recap grid, a comment question, 25 s | `headliners.json` (says PBE and not final until the file comes from the live client) |
| `reword:<augment\|item>:<slug>` | Before/after wording with the changed words marked | `pbe-preview.json` text events |
| `patch:<version\|latest>` | Patch-day lists: champion and item changes with buff/nerf marks, then the site | `patch-notes.json` (a CommunityDragon diff) |
| `pbe-new` | New PBE augments | Blocked until the files hold readable text (today: names and rarity only) |

### What each stage guarantees

- **candidates / plan** (`facts.ts`, `formats.ts`): a clip is ready only when its source text is complete (no `@value@`, `{{token}}` or markup left), fits a short, and has enough to say. Game text is quoted, never reworded; every quote carries a pointer to its source row.
- **render** (`render-short.mjs`): frames are drawn from CSS animations that are scrubbed, so the output is deterministic. Art comes from `public/assets/icons` (`node scripts/fetch-icons.mjs`), then the remote URL, then a monogram. The renderer audits every scene for text overflow, content outside the platform-safe area, and art that failed to load.
  - Frames copy the site's (`globals.css` `.aug-icon`, `.ent`): an augment sits in the rotating rarity ring with a sheen; a champion or item gets the site's plain, ungraded edge. Most CommunityDragon augment icons are a white glyph on black (the colour lives in the game's frame, which the ring redraws), so a greyscale icon gets the rarity colour as a glow behind the glyph; a coloured icon is left as it is. Clips never grey the art (the site does because its rings carry grades; a clip shows none). The site colours champion and item frames by tier, which a clip never says, so the patch-day site scene switches that colour off (`PLAIN_FRAMES_CSS`). When the site's frame styling changes, change the `.art` rules to match.
  - Timing sits on a half-second beat (120 BPM): scene lengths and the moment each quoted line starts are multiples of 0.5 s, so a sound added inside the app lands on the cuts. A clip that is meant to loop (`loop` on its closing card) fades its last card out so the last frame matches the first.
  - Colour: each scene has one subject colour (the augment's rarity colour, a Headliner band's colour). They are ours, never a grade and never Riot's artwork.
- **qa** (`qa.ts`): banned-word copy lint (win rate, best/pick advice, tier letters, new-augment counts, endorsement claims), 10–30 s length, closing disclaimer, each quote re-read from its source file, a re-plan that must give the same scenes (so a clip rendered before a data refresh cannot go out stale), and the render audit. Placeholder art (`--fixture-art`) fails QA unless `--allow-fixture-art`, so a layout preview cannot be posted by mistake.
- **package** (`package.ts`): YouTube / Bilibili titles and descriptions, a TikTok caption, tracked links (`utm_source=<platform>&utm_medium=short&utm_campaign=<kind>`), the data credit, the Riot disclaimer and a before-posting checklist.
- **cover**: `render` also writes `cover.png`, the opening scene's poster moment; the clip's own frame 0 is the empty stage it loops into, so set the cover by hand when posting.
- **review**: `review.md` lists QA results, what the clip quotes and where from, the captions and the checklist. `contact-sheet.png` shows one still per scene.

## Real art needs a network

CommunityDragon and Data Dragon are blocked in some sandboxes; render there with `--fixture-art --allow-fixture-art` to check layout only. The `Shorts` workflow (`.github/workflows/shorts.yml`) renders with the real icons on a runner: run it from Actions, or wait for the Friday run. It uploads an artifact with every clip and publishes the small review files (contact sheets, QA, captions) to the `shorts-preview` branch.

## Setup outside the repo

```bash
npm i --no-save playwright && npx playwright install chromium   # not a repo dependency
```

Needs node 20+ and ffmpeg. `--exe /path/to/chromium` uses an installed browser. Render flags: `--base URL` (site for `site` scenes, default `http://localhost:3100`), `--icons-dir`, `--fixture-art`, `--block-art`, `--fps`, `--jpeg-quality`.

## Before posting

- Watch the clip once with the sound off. Patch-day numbers come from CommunityDragon diffs: check each row against Riot's notes.
- A non-English explainer needs the augment's own text in that language, clean of `@value@`/`{{token}}`/icon markers; otherwise the candidate is blocked (never English text under a translated name).
- Copy outside English is machine-written (`storyboards.ts`, `explainer.ts`, `reword.ts`, `package.ts`); get a native read first.
- Sound is not baked in: add a licensed sound inside each app.
- Descriptions are quoted from the game files via the LoL Wiki and CommunityDragon. Say so in the description (the package does) and confirm the wiki's licence terms before monetizing.

## Tests

`src/lib/__tests__/shorts-*.test.ts` (facts, explainer, reword, formats, qa, package, storyboards).

## Not built yet

- Augment and item wording changes in a *live* patch (`patch-notes.json` tooltip diffs) as wording-diff clips. Today only the PBE feed produces them.
- New-PBE-augment clips: wait for the roster rows to get text (names alone are not a clip).
- Voiceover or music: platform tools do this better and licensing stays with the poster.
