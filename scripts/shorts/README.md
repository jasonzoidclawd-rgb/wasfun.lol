# Short-video clips

Vertical 1080x1920 clips for YouTube Shorts, TikTok and Bilibili, built from the site's own data and screens. Deterministic: the same storyboard renders the same video.

Rules every clip follows (owner decision 2026-10-10): no augment win rates, pick rates, tier letters or "take this" lines; no count of new augments before release day; the end card carries the Riot disclaimer. Tests: `src/lib/__tests__/shorts-storyboards.test.ts`.

## Make a clip

```bash
# 1. storyboard from data  (formats: pbe = Mayhem augments on the PBE, patch = patch-day changes)
npx jiti scripts/shorts/make-storyboard.ts pbe   zh-TW --out sb.json
npx jiti scripts/shorts/make-storyboard.ts patch en --patch 26.21 --out sb.json

# 2. render against a running site (production, or `npm run dev` on :3100)
npm i --no-save playwright          # not a repo dependency
node scripts/shorts/render-short.mjs sb.json clip.mp4 --base https://wasfun.lol
```

Needs node 20+ and ffmpeg. Use `--exe /path/to/chromium` for an installed browser and `--block-art` only where CommunityDragon is unreachable (champion and augment icons then show as blank tiles).

Exit code 3 from the storyboard step means the data holds nothing worth a clip (for example no augment events on the PBE).

## Before posting

- Watch the clip. Patch-day numbers come from CommunityDragon diffs; check each row against Riot's notes. Lists whose ranks jump more than 4x are dropped as data glitches, but other glitches can get through.
- Copy outside English is machine-written (`storyboards.ts`); get a native read first.
- Sound is not baked in: add a licensed sound inside each app.
