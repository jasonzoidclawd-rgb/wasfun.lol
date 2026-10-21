#!/usr/bin/env node
// Renders a vertical (1080x1920) short from a storyboard. Scenes are typographic
// cards in the site's Broadcast look (fonts inlined from public/fonts, art from the
// downloaded icon folder) plus, optionally, real wasfun.lol pages in a phone
// viewport. Frames are deterministic (animations are scrubbed, not played), so the
// same storyboard always renders the same video.
//
//   node scripts/shorts/render-short.mjs storyboard.json out.mp4 [options]
//
//   --base URL        site to capture "site" scenes from (default http://localhost:3100;
//                     card-only storyboards need no site at all)
//   --icons-dir DIR   downloaded icons (default public/assets/icons: aug/, champ/, item/;
//                     fill it with `node scripts/fetch-icons.mjs`)
//   --report FILE     write a JSON audit: per scene, text overflow, safe-zone breaches
//                     and whether each piece of art loaded (read by qa.ts)
//   --stills DIR      also write one PNG per scene at its final state
//   --fixture-art     draw obviously fake placeholder art instead of loading any
//                     (layout previews where icons are unreachable; never post these)
//   --block-art       abort CommunityDragon/Data Dragon requests; art shows as monograms
//   --exe PATH        Chromium to use (default: playwright's)
//   --fps N  --jpeg-quality N
// Needs: node 20+, ffmpeg on PATH, and playwright (not a repo dependency):
//   npm i --no-save playwright
// Storyboards come from scripts/shorts/cli.ts.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.error("playwright is not installed. Run: npm i --no-save playwright");
  process.exit(2);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const VALUE_OPTS = new Set(["--base", "--exe", "--fps", "--jpeg-quality", "--icons-dir", "--report", "--stills"]);
const positional = argv.filter((a, i) => !a.startsWith("--") && !VALUE_OPTS.has(argv[i - 1]));
const [storyboardPath, outPath] = positional;
if (!storyboardPath || !outPath) {
  console.error("usage: render-short.mjs storyboard.json out.mp4 [--base URL] [--icons-dir DIR] [--report FILE] [--stills DIR] [--fixture-art] [--block-art]");
  process.exit(2);
}

const sb = JSON.parse(readFileSync(storyboardPath, "utf8"));
const base = opt("base", "http://localhost:3100").replace(/\/$/, "");
const exe = opt("exe", process.env.CHROMIUM_PATH || undefined);
const fps = Number(opt("fps", sb.fps ?? 30));
const quality = Number(opt("jpeg-quality", 90));
const iconsDir = path.resolve(opt("icons-dir", path.join(ROOT, "public/assets/icons")));
const reportPath = opt("report", null);
const stillsDir = opt("stills", null);
const W = 540;
const H = 960;
const SCALE = 2; // 540x960 CSS px at 2x = 1080x1920 output
// Platform buttons and captions cover the bottom ~24% and right ~13%.
const SAFE = { left: 16, top: 12, right: W - 56, bottom: H - 214 };

const scenes = sb.scenes;
const total = scenes.reduce((sum, s) => sum + s.dur, 0);
const frames = Math.round(total * fps);
const needsSite = scenes.some((s) => s.type === "site");

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ------------------------------------------------------------------ fonts
const fontFile = (name) => {
  const file = path.join(ROOT, "public/fonts", name);
  return existsSync(file) ? `url(data:font/woff2;base64,${readFileSync(file).toString("base64")}) format("woff2")` : null;
};
const FONT_FACES = [
  ["BcDisplay", "barlow-condensed", [500, 600, 700, 800]],
  ["BcBody", "barlow", [400, 500, 600, 700]],
]
  .flatMap(([family, stem, weights]) =>
    weights.map((w) => {
      const src = fontFile(`${stem}-${w}.woff2`);
      return src ? `@font-face{font-family:"${family}";font-weight:${w};src:${src};font-display:block}` : "";
    }),
  )
  .join("\n");

const CJK_STACK = { en: "", "zh-TW": '"Noto Sans TC",', "zh-CN": '"Noto Sans SC",', ja: '"Noto Sans JP",', ko: '"Noto Sans KR",' };
const FONT_QUERY = {
  "zh-TW": "Noto+Sans+TC:wght@500;800",
  "zh-CN": "Noto+Sans+SC:wght@500;800",
  ja: "Noto+Sans+JP:wght@500;800",
  ko: "Noto+Sans+KR:wght@500;800",
};
const cjk = CJK_STACK[sb.locale] ?? "";
const fontLink = FONT_QUERY[sb.locale] ? `https://fonts.googleapis.com/css2?family=${FONT_QUERY[sb.locale]}&display=swap` : null;

// ------------------------------------------------------------------ overlay css
const CSS = `
${FONT_FACES}
nextjs-portal, [data-nextjs-toast], [data-nextjs-dev-tools-button] { display: none !important; }
#__ov { --t: 0; --accent: oklch(0.74 0.19 295); --display: "BcDisplay", "Barlow Condensed", ${cjk} system-ui, sans-serif;
  --body: "BcBody", "Barlow", ${cjk} system-ui, sans-serif;
  position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden;
  font-family: var(--display); color: #f4f2f7; }
#__ov * { box-sizing: border-box; }
.rise { animation: rise .55s cubic-bezier(.2,.8,.2,1) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
.slide { animation: slide .5s cubic-bezier(.2,.8,.2,1) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
.pop { animation: pop .6s cubic-bezier(.2,1.1,.3,1) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes rise { from { opacity: 0; transform: translateY(26px); } to { opacity: 1; transform: none; } }
@keyframes slide { from { opacity: 0; transform: translateX(-60px); } to { opacity: 1; transform: none; } }
@keyframes pop { from { opacity: 0; transform: scale(.86); } to { opacity: 1; transform: none; } }
@keyframes dim { from { opacity: 1; } to { opacity: .5; } }
.card { position: absolute; inset: 0; background:
  radial-gradient(120% 55% at 0% 0%, oklch(0.74 0.19 295 / .26), transparent 62%),
  radial-gradient(90% 45% at 100% 100%, oklch(0.74 0.19 295 / .12), transparent 60%), #0b0a10; }
.card.silver { --glow: #cbd5e1; } .card.gold { --glow: #ffd700; } .card.prismatic { --glow: #c896ff; }
.card.silver, .card.gold, .card.prismatic { background:
  radial-gradient(110% 50% at 0% 0%, color-mix(in oklab, var(--glow) 24%, transparent), transparent 62%),
  radial-gradient(90% 45% at 100% 100%, oklch(0.74 0.19 295 / .12), transparent 60%), #0b0a10; }
/* a slow light drifting over the card, and the clip's own art as a faint watermark */
.card::after { content: ""; position: absolute; inset: 0; pointer-events: none; background:
  radial-gradient(46% 30% at calc(26% + var(--t) * 2.4%) calc(36% + var(--t) * .6%), color-mix(in oklab, var(--glow, var(--accent)) 13%, transparent), transparent 70%); }
.ghost { position: absolute; width: 640px; height: 640px; object-fit: cover; pointer-events: none; opacity: .075;
  filter: grayscale(1) blur(1.5px); -webkit-mask-image: radial-gradient(closest-side, #000 35%, transparent 100%); mask-image: radial-gradient(closest-side, #000 35%, transparent 100%);
  transform: translateY(calc(var(--t) * -5px)) rotate(-8deg); }
.brand { position: absolute; left: 28px; top: 28px; display: flex; align-items: center; gap: 10px;
  font: 800 26px/1 var(--display); letter-spacing: .02em; text-transform: uppercase; }
.brand i { width: 16px; height: 16px; background: var(--accent); display: block; }
.kicker { font: 700 22px/1 var(--display); letter-spacing: .16em; text-transform: uppercase; color: var(--accent); }
.h1 { font-weight: 800; text-transform: uppercase; line-height: .9; letter-spacing: .005em; }
.h1.accent { color: var(--accent); }
.sub { color: #b9b3c6; line-height: 1.35; font-weight: 500; }
.body { position: absolute; left: 28px; right: 72px; }
.row { display: grid; grid-template-columns: 8px minmax(0,1fr) auto; align-items: center; gap: 16px;
  height: 104px; padding: 0 20px 0 0; background: #13111b; border: 1px solid #221e2e; margin-bottom: 14px; }
.row .bar { align-self: stretch; }
.row.has-art { grid-template-columns: 8px 68px minmax(0,1fr) auto; }
.row .art { width: 68px; height: 68px; --b: 3px; --r: 9px; --k: 1.4; }
.row .art .mono { font-size: 28px; }
.rval { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
.rval .chip { font-size: 14px; padding: 5px 8px; }
.row .nm { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-weight: 800; text-transform: uppercase; font-size: 38px; line-height: 1.02; letter-spacing: .01em; }
.cjk .row .nm { font-size: 32px; }
.cjk .h1 { line-height: 1.14; }
.h1, .nm, .cap span { text-wrap: balance; }
.cjk .cap span { font-size: 33px; line-height: 1.12; }
.row .rt { display: block; margin-top: 8px; font: 700 15px/1 var(--display); letter-spacing: .14em; text-transform: uppercase; color: #8d86a0; }
.tag { font: 800 17px/1 var(--display); letter-spacing: .08em; text-transform: uppercase;
  padding: 8px 10px; border: 1.5px solid; white-space: nowrap; }
.row .val { font: 800 26px/1.05 var(--display); letter-spacing: .01em; text-align: right; white-space: nowrap; color: #f4f2f7; }
.tag.new { color: #22c55e; border-color: #22c55e66; }
.tag.gone { color: #ef4444; border-color: #ef444466; }
.tag.changed { color: var(--accent); border-color: oklch(0.74 0.19 295 / .5); }
.cap { position: absolute; left: 28px; right: 72px; bottom: 236px; display: grid; grid-template-columns: 8px minmax(0,1fr); gap: 16px;
  background: rgba(11,10,16,.88); padding: 18px 20px 18px 0; backdrop-filter: blur(6px); }
.cap i { background: var(--accent); display: block; }
.cap b { display: block; font: 700 18px/1 var(--display); letter-spacing: .16em; text-transform: uppercase; color: var(--accent); }
.cap span { display: block; margin-top: 9px; font-weight: 800; font-size: 38px; line-height: 1.02; text-transform: uppercase; }
.cta { display: inline-block; background: var(--accent); color: #0b0a10; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; }
.legal { color: #8d86a0; line-height: 1.4; font: 500 12px/1.4 system-ui, sans-serif; }
.progress { position: absolute; left: 0; top: 0; height: 5px; width: calc(var(--p, 0) * 100%); background: var(--subject, var(--accent)); }

/* art: the site's chrome frames (globals.css .aug-icon and .ent). An augment sits in a rotating
   rarity ring with a sheen, its art kept in colour; a champion or item gets the site's plain,
   ungraded edge, so a clip never hints at a tier. The ring and sheen run on --t,
   so the spin is as deterministic as every other animation here. --b ring width, --r radius,
   --k glow scale. */
.art { --b: 3px; --r: 9px; --k: 1.4; position: relative; display: block; flex: none; isolation: isolate; overflow: hidden;
  border-radius: var(--r); background: #1f1b2a; }
.art > .ring { position: absolute; left: -50%; top: -50%; width: 200%; height: 200%; background: #3d3750;
  animation: ov-spin var(--spin, 12s) linear infinite paused; animation-delay: calc(var(--t) * -1s); }
.art > .tile { position: absolute; inset: var(--b); border-radius: calc(var(--r) - 2px); overflow: hidden; background: #000; }
.art > .tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
/* Clips show no grade, so the art keeps its colour; the site greys it because its rings carry grades. */
.art.aug > .tile img { filter: saturate(1.08) contrast(1.05); }
/* CommunityDragon augment icons are mostly a white glyph on black (the colour lives in the game's frame, which we redraw as the ring).
   A greyscale icon gets the rarity colour as a glow behind the glyph, so the art is not a grey square. */
.art.aug.mono > .tile { background: radial-gradient(70% 70% at 50% 44%, color-mix(in oklab, var(--rc) 70%, #0b0a10) 0%, color-mix(in oklab, var(--rc) 26%, #07060b) 58%, #07060b 100%); }
.art.aug.mono > .tile img { mix-blend-mode: screen; filter: contrast(1.2) brightness(1.08) drop-shadow(0 0 2px #fff); }
.art .mono { width: 100%; height: 100%; display: grid; place-items: center; font: 800 44px/1 var(--display); color: #f4f2f7; background: #1a1726; }
.art > .sheen { position: absolute; top: 0; bottom: 0; left: 0; width: 60%; pointer-events: none; transform: translateX(-140%) skewX(-20deg);
  background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.34), rgba(255,255,255,0));
  animation: ov-sheen 4s ease-in-out infinite paused; animation-delay: calc(var(--t) * -1s); }
.art.plain > .sheen { display: none; }
.art.aug.prismatic { --spin: 4.8s; box-shadow: 0 0 calc(10px * var(--k)) rgba(200,150,255,.6), 0 0 calc(20px * var(--k)) rgba(124,245,196,.22); }
.art.aug.prismatic > .ring { background: conic-gradient(from 0deg, #ff7ad9, #c896ff, #8b9dff, #7fdcff, #7cf5c4, #fff28a, #ffb86b, #ff7ad9); }
.art.aug.gold { --spin: 8s; box-shadow: 0 0 calc(9px * var(--k)) rgba(255,215,0,.45), 0 0 calc(16px * var(--k)) rgba(255,170,0,.15); }
.art.aug.gold > .ring { background: conic-gradient(from 0deg, #fff6c2, #ffd700, #a8740c, #ffe36b, #fffbe6, #c9971a, #fff6c2); }
.art.aug.silver { --spin: 12s; box-shadow: 0 0 calc(7px * var(--k)) rgba(203,213,225,.28); }
.art.aug.silver > .ring { background: conic-gradient(from 0deg, #ffffff, #cbd5e1, #5b6678, #e2e8f0, #ffffff, #8a97ab, #ffffff); }
.art.aug.silver > .sheen { background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.2), rgba(255,255,255,0)); animation-duration: 6.4s; }
@keyframes ov-spin { to { transform: rotate(1turn); } }
@keyframes ov-sheen { 0%, 55% { transform: translateX(-140%) skewX(-20deg); } 82%, 100% { transform: translateX(180%) skewX(-20deg); } }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { font: 800 17px/1 var(--display); letter-spacing: .09em; text-transform: uppercase; padding: 7px 10px; border: 1.5px solid #3a3548; color: #b9b3c6; white-space: nowrap; }
/* the site's rarity chip: the rarity colour at 55% for the edge and 10% for the fill */
.chip.silver { color: #94a3b8; border-color: #94a3b88c; background: #94a3b81a; } .chip.gold { color: #ffd700; border-color: #ffd70080; background: #ffd7001a; }
.chip.prismatic { color: #c896ff; border-color: #c896ff8c; background: #c896ff1a; }
.chip.buff { color: #22c55e; border-color: #22c55e88; } .chip.nerf { color: #ef4444; border-color: #ef444488; }

/* explainer */
.xcol { position: absolute; left: 28px; right: 72px; top: 80px; display: flex; flex-direction: column; gap: 18px; }
.xhead { display: flex; gap: 16px; align-items: center; margin-top: 6px; }
.xhead .art { width: 120px; height: 120px; --b: 5px; --r: 16px; --k: 2.6; }
.xhead .nm { font-weight: 800; text-transform: uppercase; line-height: 1.06; letter-spacing: .01em; font-size: 50px; color: var(--rc, #fff); text-shadow: 0 0 28px color-mix(in oklab, var(--rc, #fff) 45%, transparent); }
.cjk .xhead .nm { font-size: 42px; line-height: 1.16; }
.xlabel { display: flex; align-items: center; gap: 12px; margin-top: 4px; }
.xlabel i { width: 28px; height: 4px; background: var(--rc, var(--accent)); display: block; }
.xcard { background: #13111b; border: 1px solid #221e2e;
  border-left: 6px solid var(--rc, var(--accent)); padding: 22px 22px 8px; font-family: var(--body); color: #ece9f3;
  font-weight: 600; line-height: 1.28; overflow: hidden; }
.cjk .xcard { line-height: 1.42; font-weight: 500; }
.xcard p { margin: 0 0 14px; animation: rise .5s cubic-bezier(.2,.8,.2,1) both paused, dim .5s linear forwards paused;
  animation-delay: calc((var(--d, 0) - var(--t)) * 1s), calc((var(--d2, 9999) - var(--t)) * 1s); }
.xcard .n { color: #fff; font-weight: 800; background: color-mix(in oklab, var(--rc, var(--accent)) 30%, transparent); padding: 0 4px; margin: 0 -1px; }
.rng { white-space: nowrap; }
.xnote { font: 600 15px/1.3 var(--body); color: #8d86a0; }

/* before / after wording */
.dgroup { display: flex; flex-direction: column; gap: 14px; font-family: var(--body); font-size: 30px; line-height: 1.3; }
.dpanel { background: #13111b; border: 1px solid #221e2e; border-left: 6px solid #3a3548; padding: 16px 20px 14px; color: #ece9f3; font-weight: 600;
  animation: rise .5s cubic-bezier(.2,.8,.2,1) both paused, dim .5s linear forwards paused;
  animation-delay: calc((var(--d, 0) - var(--t)) * 1s), calc((var(--d2, 9999) - var(--t)) * 1s); }
.dpanel.after { border-left-color: #22c55e; }
.cjk .dpanel { line-height: 1.42; font-weight: 500; }
.dlabel { font: 800 16px/1 var(--display); letter-spacing: .16em; text-transform: uppercase; color: #8d86a0; margin-bottom: 10px; }
.dpanel.after .dlabel { color: #22c55e; }
.dpanel .del { color: #ff8f8f; text-decoration: line-through; text-decoration-thickness: 2px; background: rgba(239,68,68,.16); padding: 0 3px; }
.dpanel .add { color: #7ff0b0; font-weight: 800; background: rgba(34,197,94,.2); padding: 0 3px; }
.dpanel .el { color: #8d86a0; }

/* hero */
.hero-art { position: absolute; left: 28px; top: 132px; width: 212px; height: 212px; }
.hero-art .art { width: 100%; height: 100%; --b: 8px; --r: 20px; --k: 5; }
.hero-art .mono { font-size: 96px; }
/* hook / deck clips: one subject colour per scene (--subject, also --accent), stage beams, a counter,
   a word-by-word headline and an equaliser. Everything runs on --t like the rest. */
.card.subject { --glow: var(--subject); background:
  radial-gradient(120% 55% at 0% 0%, color-mix(in oklab, var(--subject) 30%, transparent), transparent 62%),
  radial-gradient(90% 50% at 100% 100%, color-mix(in oklab, var(--subject) 16%, transparent), transparent 60%), #0b0a10; }
.beam { position: absolute; top: -40px; left: var(--bx, 50%); width: 300px; height: 820px; margin-left: -150px; transform-origin: 50% 0;
  background: linear-gradient(to bottom, color-mix(in oklab, var(--subject) 52%, transparent), transparent 88%);
  clip-path: polygon(45% 0, 55% 0, 100% 100%, 0 100%); opacity: .5; mix-blend-mode: screen;
  transform: rotate(calc(sin(calc(var(--t) * 1.7 + var(--ph, 0))) * 15deg)); }
.wipe { position: absolute; left: 0; top: 0; height: 6px; background: var(--subject); transform-origin: 0 50%;
  animation: wipe .3s cubic-bezier(.2,.8,.2,1) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes wipe { from { transform: scaleX(0); width: 100%; } to { transform: scaleX(1); width: 100%; } }
.flash { position: absolute; inset: 0; background: var(--subject); pointer-events: none;
  animation: flash .24s ease-out both paused; animation-delay: calc((0 - var(--t)) * 1s); }
@keyframes flash { from { opacity: .4; } to { opacity: 0; } }
.hw { display: inline-block; margin-right: .2em; font-weight: 800; text-transform: uppercase; line-height: .92; letter-spacing: .005em;
  animation: wordpop .34s cubic-bezier(.2,.9,.25,1.05) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
.hw.accent { color: var(--subject); transform-origin: 0 100%; text-shadow: 0 0 34px color-mix(in oklab, var(--subject) 55%, transparent); }
.hl { white-space: nowrap; line-height: .94; }
.cjk .hl, .cjk .hw { line-height: 1.14; }
@keyframes wordpop { from { opacity: 0; transform: translateY(38px) scale(.9); } to { opacity: 1; transform: none; } }
.pips { display: flex; gap: 6px; margin-top: 12px; }
.pips i { display: block; width: 26px; height: 6px; background: #2a2636; }
.pips i.on { background: var(--subject); }
.cnt { position: absolute; left: 28px; top: 70px; font: 800 26px/1 var(--display); letter-spacing: .04em; }
.cnt b { color: var(--subject); font-weight: 800; }
.cnt span { color: #8d86a0; }
.ghostnum { position: absolute; right: 40px; top: 120px; font: 800 380px/1 var(--display); color: var(--subject); opacity: .1;
  transform: translateY(calc(var(--t) * -4px)); letter-spacing: -.02em; }
.bnm { font-weight: 800; text-transform: uppercase; font-size: 92px; line-height: 1.17; letter-spacing: .005em; color: var(--subject);
  text-shadow: 0 0 36px color-mix(in oklab, var(--subject) 50%, transparent);
  animation: bandpop .4s cubic-bezier(.2,.9,.25,1.05) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes bandpop { from { opacity: 0; transform: translateX(-46px) scale(.92) rotate(-2deg); } to { opacity: 1; transform: none; } }
.cjk .bnm { font-size: 80px; line-height: 1.2; }
.blabel { display: flex; align-items: center; gap: 12px; margin-top: 34px; }
.blabel i { width: 28px; height: 4px; background: var(--subject); display: block; }
.brule { margin-top: 14px; font: 700 42px/1.16 var(--body); color: #fff; }
.cjk .brule { font-weight: 600; line-height: 1.32; font-size: 38px; }
.eq { position: absolute; left: 28px; right: 72px; top: 668px; height: 78px; display: flex; align-items: flex-end; gap: 6px; opacity: .9; }
.eq i { flex: 1; display: block; background: var(--subject);
  height: calc(8px + 68px * (.5 + .5 * sin(calc(var(--t) * 7.5 + var(--i) * .85))));
  -webkit-mask-image: linear-gradient(to top, #000 30%, transparent); mask-image: linear-gradient(to top, #000 30%, transparent); }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 4px; }
.gcell { display: grid; grid-template-columns: 6px minmax(0,1fr); gap: 12px; background: #13111b; border: 1px solid #221e2e; padding: 10px 10px 10px 0; min-height: 118px;
  animation: pop .45s cubic-bezier(.2,1.1,.3,1) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
.gcell i { background: var(--c); display: block; }
.gcell .gn { font: 800 28px/1 var(--display); letter-spacing: .01em; text-transform: uppercase; color: var(--c); }
.cjk .gcell .gn { font-size: 26px; }
.gcell .gr { margin-top: 8px; font: 600 17px/1.28 var(--body); color: #cfc9dd; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.cjk .gcell .gr { font-size: 16px; line-height: 1.34; font-weight: 500; }
.prompt { display: flex; align-items: center; gap: 12px; margin-top: 30px; font: 700 24px/1.2 var(--body); color: #e6e1f0; }
.prompt i { width: 6px; align-self: stretch; background: var(--subject, var(--accent)); display: block; }

/* big hero (augment explainers): the art in colour at poster size, the name in the rarity colour */
.hero-art.big { top: 116px; width: 260px; height: 260px; animation: settle .55s cubic-bezier(.2,.9,.25,1.05) both paused; animation-delay: calc((0 - var(--t)) * 1s); }
.hero-art.big .art { --b: 10px; --r: 26px; --k: 7; }
@keyframes settle { from { transform: scale(.88) rotate(-3deg); opacity: 0; } to { transform: none; opacity: 1; } }
.hname { font-weight: 800; text-transform: uppercase; line-height: 1.16; letter-spacing: .005em; color: var(--subject); text-wrap: balance;
  text-shadow: 0 0 38px color-mix(in oklab, var(--subject) 50%, transparent);
  animation: bandpop .4s cubic-bezier(.2,.9,.25,1.05) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
.cjk .hname { line-height: 1.2; }
/* stage: the quoted text is laid out whole but unseen; each word appears, in the rarity colour, when the clip reaches it, then settles */
.stext { --wc: #ece9f3; font-family: var(--body); color: var(--wc); font-weight: 600; line-height: 1.26; font-size: 30px; word-spacing: .12em; } /* Barlow's space is 0.2em: ")(" reads as a typo on a phone */
.cjk .stext { line-height: 1.42; font-weight: 500; }
.sline { margin: 0 0 .55em; animation: dimline .4s ease-out both paused; animation-delay: calc((var(--d2, 9999) - var(--t)) * 1s); }
@keyframes dimline { from { opacity: 1; } to { opacity: .62; } }
.sline.head { --wc: #fff; font-size: 1.5em; font-weight: 800; line-height: 1.12; color: var(--wc); }
.cjk .sline.head { line-height: 1.3; }
/* a word flashes the rarity colour as it is reached, then settles: the colour travels along the sentence at reading pace */
.w { opacity: 0; animation: wlit .5s ease-out both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes wlit { 0% { opacity: 0; color: var(--rc); } 28% { opacity: 1; color: var(--rc); } 100% { opacity: 1; color: var(--wc); } }
/* Korean breaks between words, not inside them; no one-word last lines */
.ko .stext, .ko .brule { word-break: keep-all; }
.sline, .brule { text-wrap: pretty; }
.brule { text-wrap: balance; }
.g { white-space: nowrap; }
.w.n { --wc: #fff; font-weight: 800; color: var(--wc); white-space: nowrap; font-variant-numeric: tabular-nums; }
.w.cn { display: inline-block; text-align: left; background: color-mix(in oklab, var(--rc) 32%, transparent); padding: 0 .16em; margin: 0 -.02em;
  animation: wlit .5s ease-out both paused, numpop .5s cubic-bezier(.2,1.2,.3,1) both paused;
  animation-delay: calc((var(--d, 0) - var(--t)) * 1s), calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes numpop { 0% { transform: scale(1); } 35% { transform: scale(1.2); } 100% { transform: scale(1); } }
.pips.big { display: flex; gap: 8px; margin: .35em 0 .75em; }
.pips.big i { width: 46px; height: 12px; background: #2a2636; animation: pipon .25s ease-out both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes pipon { from { background: #2a2636; transform: scaleY(1); } 50% { transform: scaleY(2.2); } to { background: var(--rc); transform: scaleY(1); } }
.fadeout { animation: fadeout .5s ease-in both paused; animation-delay: calc((var(--out, 9999) - var(--t)) * 1s); }
/* the art flies from poster size into the header, so the cut from the hook to the reading scene is one move */
.xhead .art.flip { position: relative; z-index: 3; transform-origin: 0 0; animation: flip .5s cubic-bezier(.2,.8,.2,1) both paused; animation-delay: calc((0 - var(--t)) * 1s); }
@keyframes flip { from { transform: translate(0, 30px) scale(2.1667); } to { transform: none; } }
/* the art rings out when a counted figure lands (the count has finished); the ring passes behind the name and chips, and is gone before it reaches the headline */
.pulse { position: absolute; left: 0; top: 6px; width: 120px; height: 120px; border-radius: 22px; border: 5px solid var(--rc); box-sizing: border-box; pointer-events: none; opacity: 0; z-index: 1;
  box-shadow: 0 0 26px var(--rc), inset 0 0 18px color-mix(in oklab, var(--rc) 60%, transparent);
  animation: pulse .9s cubic-bezier(.15,.7,.3,1) forwards paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes pulse { 0% { opacity: 1; transform: scale(1); } 40% { opacity: .55; } 100% { opacity: 0; transform: scale(1.7); } }
.xhead > div:not(.art), .xcol .chips { position: relative; z-index: 2; }
.xhead .art { filter: drop-shadow(0 0 calc(7px + 6px * sin(calc(var(--t) * 2.6))) color-mix(in oklab, var(--rc, var(--accent)) 70%, transparent)); }
/* motes: slow lights rising through the frame, one pass each, on the same clock */
.mote { position: absolute; left: var(--x); top: 0; width: var(--s); height: var(--s); border-radius: 50%; background: var(--subject); pointer-events: none;
  opacity: calc(.12 + .38 * (.5 + .5 * sin(calc(var(--t) * 1.9 + var(--o)))));
  transform: translateY(calc(980px - mod(calc(var(--t) * var(--v) + var(--o) * 90), 1040) * 1px)); }
.cjk .hw { margin-right: .06em; }
@keyframes fadeout { from { opacity: 1; } to { opacity: 0; } }
`;

const RARITY = {
  silver: { color: "#cbd5e1" },
  gold: { color: "#ffd700" },
  prismatic: { color: "#c896ff" },
};

// ------------------------------------------------------------------ art
const dataUri = new Map();
function localIcon(kind, id) {
  const file = path.join(iconsDir, kind, `${id}.png`);
  if (!existsSync(file)) return null;
  if (!dataUri.has(file)) dataUri.set(file, `data:image/png;base64,${readFileSync(file).toString("base64")}`);
  return dataUri.get(file);
}
function fixtureIcon(art) {
  let h = 0;
  for (const ch of `${art.kind}:${art.id}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const letter = [...String(art.alt ?? art.id)][0]?.toUpperCase() ?? "?";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${hue} 55% 38%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 60% 18%)"/></linearGradient></defs>
    <rect width="120" height="120" fill="url(#g)"/><path d="M60 14 106 60 60 106 14 60Z" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
    <text x="60" y="76" font-size="50" font-family="sans-serif" font-weight="800" text-anchor="middle" fill="#fff" fill-opacity=".9">${esc(letter)}</text>
    <text x="60" y="112" font-size="9" font-family="sans-serif" text-anchor="middle" fill="#fff" fill-opacity=".6">FIXTURE ART</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
/** { src, via } for one art ref, or null when nothing may be loaded. */
function resolveArt(art) {
  if (!art) return null;
  if (flag("fixture-art")) return { src: fixtureIcon(art), via: "fixture" };
  const local = localIcon(art.kind, art.id);
  if (local) return { src: local, via: "local" };
  if (art.url && !flag("block-art")) return { src: art.url, via: "remote" };
  return { src: null, via: "missing" };
}
function artMarkup(art, rarity, cls = "") {
  const r = resolveArt(art);
  const letter = esc([...String(art?.alt ?? "?")][0]?.toUpperCase() ?? "?");
  const attrs = `data-qa="art" data-art-id="${esc(art ? `${art.kind}:${art.id}` : "none")}" data-art-via="${r?.via ?? "none"}"`;
  const img = r?.src ? `<img src="${esc(r.src)}" alt="${esc(art.alt)}" />` : `<div class="mono">${letter}</div>`;
  // Augments wear their rarity ring; champions and items the site's plain, ungraded edge.
  const kind = art?.kind === "aug" ? `aug ${rarity === "prismatic" || rarity === "gold" ? rarity : "silver"}` : "plain";
  const rc = RARITY[rarity]?.color ?? RARITY.silver.color;
  return `<div class="art ${kind} ${cls}" style="--rc:${rc}" ${attrs}><span class="ring"></span><span class="tile">${img}</span><span class="sheen"></span></div>`;
}

/** Slow lights rising through the frame (positions fixed, motion on the scene clock). `gutters` keeps them out of the text column. */
function motesMarkup(n = 14, gutters = false) {
  return Array.from({ length: n }, (_, i) => {
    const unit = (i * 0.618034 + 0.13) % 1;
    // In the reading scene the lights keep to the margins: next to a word a speck reads as a stray full stop.
    const x = gutters ? (i % 2 ? Math.round(486 + unit * 40) : Math.round(5 + unit * 16)) : Math.round(unit * 500 + 14);
    const size = 3 + (i % 3);
    const speed = 22 + ((i * 7) % 5) * 7;
    const offset = ((i * 0.37) % 1) * 11;
    return `<i class="mote" style="--x:${x}px;--s:${size}px;--v:${speed};--o:${offset.toFixed(2)}"></i>`;
  }).join("");
}

function ghostMarkup(art, style) {
  const r = resolveArt(art);
  return r?.src ? `<img class="ghost" src="${esc(r.src)}" alt="" style="${style}" />` : "";
}

// ------------------------------------------------------------- scene markup
// A range such as "0% – 50%" must not break at its dash, so the three runs share a no-break group.
const runHtml = (r) => (r.num ? `<span class="n">${esc(r.text)}</span>` : esc(r.text));
const isDash = (r) => r && !r.num && /^\s*[–-]\s*$/.test(r.text);
function runsMarkup(runs) {
  let html = "";
  for (let i = 0; i < runs.length; i++) {
    if (runs[i].num && isDash(runs[i + 1]) && runs[i + 2]?.num) {
      html += `<span class="rng">${runHtml(runs[i])}${esc(runs[i + 1].text)}${runHtml(runs[i + 2])}</span>`;
      i += 2;
    } else {
      html += runHtml(runs[i]);
    }
  }
  return html;
}

function chipsMarkup(chips) {
  return (chips ?? []).map((c) => `<span class="chip ${esc(c.tone ?? "neutral")}">${esc(c.text)}</span>`).join("");
}

// ---- stage: word-by-word reveal of quoted text
/** How long a counted figure takes to count up; its pulse on the art fires when it lands. */
const COUNT_SECONDS = 0.7;
/** A bracket group up to this wide never breaks across lines (wider ones may). */
const MAX_GROUP_UNITS = 26;
const CJK_RE = /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/;
const unitsOf = (text) => [...text].reduce((n, ch) => n + (CJK_RE.test(ch) ? 2 : 1), 0);
/** Words (and CJK characters) of one line, numbers whole; a range split by percent signs stays together. */
function stagePieces(runs) {
  const out = [];
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    if (r.num) {
      if (isDash(runs[i + 1]) && runs[i + 2]?.num) {
        out.push({ text: r.text + runs[i + 1].text + runs[i + 2].text, num: true, count: Boolean(r.count || runs[i + 2].count) });
        i += 2;
      } else {
        out.push({ text: r.text, num: true, count: Boolean(r.count) });
      }
    } else {
      for (const tok of r.text.split(/(\s+)/)) {
        if (!tok) continue;
        if (/^\s+$/.test(tok)) out.push({ text: tok, space: true });
        else if (CJK_RE.test(tok)) for (const ch of tok) out.push({ text: ch });
        else out.push({ text: tok });
      }
    }
  }
  return out;
}
/** The pieces of a line with the second each is reached, by width. */
function stageTimed(line) {
  const pieces = stagePieces(line.runs);
  const total = pieces.reduce((n, p) => n + unitsOf(p.text), 0) || 1;
  let seen = 0;
  return pieces.map((p) => {
    const d = line.at + line.read * (seen / total);
    seen += unitsOf(p.text);
    return { ...p, d };
  });
}
const bracketDepth = (text) => (text.match(/\(/g) ?? []).length - (text.match(/\)/g) ?? []).length;
/** Pieces with each short "(…)" group gathered, so a bracket never splits across two lines. */
function bracketGroups(pieces) {
  const out = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (!p.space && bracketDepth(p.text) > 0) {
      let depth = 0;
      let j = i;
      for (; j < pieces.length; j++) {
        if (!pieces[j].space) depth += bracketDepth(pieces[j].text);
        if (depth <= 0) break;
      }
      const group = pieces.slice(i, j + 1);
      const units = group.reduce((n, g) => n + unitsOf(g.text), 0);
      if (j < pieces.length && depth <= 0 && units <= MAX_GROUP_UNITS && !group.some((g) => CJK_RE.test(g.text))) {
        out.push({ group });
        i = j;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}
function stageLineMarkup(line, nextAt) {
  const one = (p) => {
    const d = p.d.toFixed(2);
    if (p.space) return esc(p.text);
    const cls = `w${p.num ? " n" : ""}${p.count ? " cn" : ""}`;
    const count = p.count ? ` data-count="${esc(p.text)}" data-at="${d}" data-dur="${COUNT_SECONDS}"` : "";
    return `<span class="${cls}" style="--d:${d}"${count}>${esc(p.text)}</span>`;
  };
  const words = bracketGroups(stageTimed(line))
    .map((item) => (item.group ? `<span class="g">${item.group.map(one).join("")}</span>` : one(item)))
    .join("");
  return `<p class="sline${line.headline ? " head" : ""}" style="--d2:${nextAt}">${words}</p>`;
}

function cardScene(scene) {
  if (scene.type === "title") {
    const lines = scene.lines.map(
      (line, i) => `<div class="h1 rise" style="--d:${0.15 + i * 0.16};font-size:${scene.size ?? 84}px">${esc(line)}</div>`,
    );
    return `
      <div class="card"></div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="body" style="top:${scene.top ?? 300}px;right:36px">
        <div class="kicker rise" style="--d:0">${esc(scene.kicker)}</div>
        <div style="margin-top:22px">${lines.join("")}</div>
        ${scene.sub ? `<div class="sub rise" style="--d:.75;margin-top:26px;font-size:24px">${esc(scene.sub)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "hero" && scene.big) {
    const name = scene.lines
      .map((line) => `<div class="hname" data-qa="text" data-fit="2" style="--d:.1;font-size:${scene.size ?? 104}px">${esc(line)}</div>`)
      .join("");
    return `
      <div class="card subject"></div>
      <div class="beam" style="--bx:66%;--ph:0"></div><div class="beam" style="--bx:22%;--ph:2.4;opacity:.3"></div>
      ${motesMarkup()}
      <div class="wipe" style="--d:0"></div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="hero-art big">${artMarkup(scene.art, scene.rarity, "glow")}</div>
      <div class="body" style="top:402px;right:58px" data-qa="text">
        <div class="kicker rise" style="--d:.08">${esc(scene.kicker)}</div>
        <div style="margin-top:16px">${name}</div>
        ${scene.chips?.length ? `<div class="chips rise" style="--d:.4;margin-top:22px">${chipsMarkup(scene.chips)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "stage") {
    const lines = scene.lines.map((line, i) => {
      const next = scene.lines[i + 1];
      const row = stageLineMarkup(line, next ? next.at : 9999);
      if (scene.pips && scene.pips.line === i) {
        const pips = Array.from({ length: scene.pips.count }, (_, k) => `<i style="--d:${(scene.pips.at + k * 0.5).toFixed(2)}"></i>`).join("");
        return `${row}<div class="pips big">${pips}</div>`;
      }
      return row;
    });
    return `
      <div class="card subject"></div>
      <div class="beam" style="--bx:80%;--ph:1.3;opacity:.3"></div>
      ${motesMarkup(12, true)}
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="xcol" style="--rc:${scene.color}">
        ${scene.lines
          .flatMap((line) => stageTimed(line).filter((p) => p.count).map((p) => `<i class="pulse" style="--d:${(p.d + COUNT_SECONDS).toFixed(2)}"></i>`))
          .join("")}
        <div class="xhead">
          ${artMarkup(scene.art, scene.rarity, "flip")}
          <div style="min-width:0"><div class="kicker rise" style="--d:.22;margin-bottom:10px;font-size:18px">${esc(scene.kicker)}</div>
            <div class="nm rise" style="--d:.3" data-qa="text" data-fit="2">${esc(scene.name)}</div></div>
        </div>
        <div class="chips rise" style="--d:.4" data-qa="text">${chipsMarkup(scene.chips)}</div>
        <div class="stext" data-qa="text" data-fit-box="1" data-fit-start="40">${lines.join("")}</div>
      </div>
      <div class="flash"></div>`;
  }
  if (scene.type === "hero") {
    const lines = scene.lines
      .map(
        (line, i) =>
          `<div class="h1 rise ${i === scene.accent ? "accent" : ""}" data-fit="2" style="--d:${0.35 + i * 0.16};font-size:${scene.size ?? 72}px">${esc(line)}</div>`,
      )
      .join("");
    return `
      <div class="card ${scene.rarity ?? ""}"></div>
      ${ghostMarkup(scene.art, "right:-190px;top:300px")}
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="hero-art pop" style="--d:.05">${artMarkup(scene.art, scene.rarity, "glow")}</div>
      <div class="body" style="top:372px;right:56px" data-qa="text">
        <div class="kicker rise" style="--d:.2">${esc(scene.kicker)}</div>
        <div style="margin-top:20px">${lines}</div>
        ${scene.chips?.length ? `<div class="chips rise" style="--d:.8;margin-top:24px">${chipsMarkup(scene.chips)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "explain") {
    const beats = scene.beats
      .map((b, i) => {
        const next = scene.beats[i + 1];
        return `<p style="--d:${b.at};--d2:${next ? next.at : 9999}">${runsMarkup(b.runs)}</p>`;
      })
      .join("");
    const rc = RARITY[scene.rarity]?.color ?? "var(--accent)";
    return `
      <div class="card ${scene.rarity ?? ""}"></div>
      ${ghostMarkup(scene.art, "right:-250px;top:130px")}
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="xcol" style="--rc:${rc}">
        <div class="xhead rise" style="--d:0">
          ${artMarkup(scene.art, scene.rarity)}
          <div style="min-width:0"><div class="kicker" style="margin-bottom:10px;font-size:18px">${esc(scene.kicker)}</div>
            <div class="nm" data-qa="text" data-fit="2">${esc(scene.name)}</div></div>
        </div>
        <div class="chips rise" style="--d:.15" data-qa="text">${chipsMarkup(scene.chips)}</div>
        <div class="xlabel kicker rise" style="--d:.25"><i></i>${esc(scene.label)}</div>
        <div class="xcard" data-qa="text" data-fit-box="1">${beats}</div>
        ${scene.note ? `<div class="xnote rise" style="--d:.4">${esc(scene.note)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "diff") {
    const rc = RARITY[scene.rarity]?.color ?? "var(--accent)";
    const ops = (list) =>
      list
        .map((op) => (op.type === "del" ? `<span class="del">${esc(op.text)}</span>` : op.type === "add" ? `<span class="add">${esc(op.text)}</span>` : op.text === "…" ? `<span class="el">…</span>` : esc(op.text)))
        .join(" ");
    return `
      <div class="card ${scene.rarity ?? ""}"></div>
      ${ghostMarkup(scene.art, "right:-250px;top:130px")}
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="xcol" style="--rc:${rc}">
        <div class="xhead rise" style="--d:0">
          ${artMarkup(scene.art, scene.rarity)}
          <div style="min-width:0"><div class="kicker" style="margin-bottom:10px;font-size:18px">${esc(scene.kicker)}</div>
            <div class="nm" data-qa="text" data-fit="2">${esc(scene.name)}</div></div>
        </div>
        ${scene.chips.length ? `<div class="chips rise" style="--d:.15" data-qa="text">${chipsMarkup(scene.chips)}</div>` : ""}
        <div class="dgroup" data-qa="text" data-fit-box="1">
          <div class="dpanel before" style="--d:.4;--d2:${scene.afterAt}"><div class="dlabel">${esc(scene.beforeLabel)}</div>${ops(scene.before)}</div>
          <div class="dpanel after" style="--d:${scene.afterAt}"><div class="dlabel">${esc(scene.afterLabel)}</div>${ops(scene.after)}</div>
        </div>
        ${scene.note ? `<div class="xnote rise" style="--d:.6">${esc(scene.note)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "list") {
    const rows = scene.items
      .map((item, i) => {
        const r = RARITY[item.rarity] ?? null;
        const dchip = item.direction ? `<span class="chip ${item.direction === "buff" ? "buff" : item.direction === "nerf" ? "nerf" : ""}">${esc(item.directionLabel ?? item.direction)}</span>` : "";
        const right = item.value
          ? `<div class="rval"><div class="val">${esc(item.value)}</div>${dchip}</div>`
          : item.tag
            ? `<div class="tag ${esc(item.tagKind ?? "changed")}">${esc(item.tag)}</div>`
            : "";
        const sub = item.sub ?? item.rarityLabel;
        return `<div class="row slide ${item.art ? "has-art" : ""}" style="--d:${0.4 + i * 0.32}">
          <div class="bar" style="background:${r ? r.color : "oklch(0.74 0.19 295)"}"></div>
          ${item.art ? artMarkup(item.art, item.rarity ?? null) : ""}
          <div style="min-width:0"><span class="nm" data-qa="text" data-fit="2">${esc(item.name)}</span>${sub ? `<span class="rt">${esc(sub)}</span>` : ""}</div>
          ${right}
        </div>`;
      })
      .join("");
    return `
      <div class="card"></div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="body" style="top:170px">
        <div class="kicker rise" style="--d:0">${esc(scene.kicker)}</div>
        <div class="h1 rise" data-fit="1" style="--d:.1;font-size:${scene.size ?? 64}px;margin:18px 0 28px">${esc(scene.title)}</div>
        ${rows}
        ${scene.note ? `<div class="sub rise" style="--d:${0.6 + scene.items.length * 0.32};margin-top:18px;font-size:20px">${esc(scene.note)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "hook") {
    let n = 0;
    const lines = scene.lines
      .map((words) => {
        const html = words
          .map((w) => {
            const i = n++;
            return `<span class="hw ${i === scene.accent ? "accent" : ""}" style="--d:${(0.05 + i * 0.12).toFixed(2)}">${esc(w)}</span>`;
          })
          .join("");
        return `<div class="hl" data-fit="1" style="font-size:${scene.size ?? 104}px">${html}</div>`;
      })
      .join("");
    return `
      <div class="card subject"></div>
      <div class="beam" style="--bx:66%;--ph:0"></div><div class="beam" style="--bx:22%;--ph:2.4;opacity:.3"></div>
      <div class="wipe" style="--d:0"></div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="body" style="top:170px;right:58px" data-qa="text">
        <div class="kicker rise" style="--d:.05">${esc(scene.kicker)}</div>
        <div style="margin-top:24px">${lines}</div>
        ${scene.sub ? `<div class="sub rise" style="--d:${(0.3 + n * 0.12).toFixed(2)};margin-top:26px;font-size:24px">${esc(scene.sub)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "band") {
    const pips = Array.from({ length: scene.total }, (_, i) => `<i class="${i < scene.index ? "on" : ""}"></i>`).join("");
    const eq = Array.from({ length: 16 }, (_, i) => `<i style="--i:${i}"></i>`).join("");
    return `
      <div class="card subject"></div>
      <div class="beam" style="--bx:70%;--ph:${(scene.index * 1.3).toFixed(1)}"></div>
      <div class="ghostnum">${String(scene.index).padStart(2, "0")}</div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="cnt"><b>${String(scene.index).padStart(2, "0")}</b><span> / ${String(scene.total).padStart(2, "0")}</span><div class="pips">${pips}</div></div>
      <div class="body" style="top:190px;right:58px">
        <div class="kicker rise" style="--d:.05">${esc(scene.kicker)}</div>
        <div class="bnm" data-qa="text" data-fit="2" style="--d:.08;margin-top:22px">${esc(scene.title)}</div>
        <div class="blabel kicker rise" style="--d:.4"><i></i>${esc(scene.label)}</div>
        <div class="brule rise" data-qa="text" data-fit="4" style="--d:.5">${esc(scene.rule)}</div>
      </div>
      <div class="eq">${eq}</div>
      <div class="flash"></div>`;
  }
  if (scene.type === "bands") {
    const cells = scene.items
      .map(
        (item, i) =>
          `<div class="gcell" style="--c:${esc(item.color)};--d:${(0.45 + i * 0.12).toFixed(2)}"><i></i><div style="min-width:0"><div class="gn" data-qa="text" data-fit="1">${esc(item.title)}</div><div class="gr" data-qa="text">${esc(item.rule)}</div></div></div>`,
      )
      .join("");
    return `
      <div class="card"></div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="body" style="top:112px">
        <div class="kicker rise" style="--d:0">${esc(scene.kicker)}</div>
        <div class="h1 rise" data-fit="1" style="--d:.1;font-size:56px;margin:12px 0 18px">${esc(scene.title)}</div>
        <div class="grid2">${cells}</div>
      </div>`;
  }
  if (scene.type === "end") {
    // A looping clip fades the card out so its last frame matches the hook's first.
    // The two beams are drawn where the opening scene's beams start (--t:0), so the loop closes on the same light.
    return `
      <div class="card ${scene.color ? "subject" : ""}"></div>
      ${scene.loop ? `<div class="beam" style="--t:0;--bx:66%;--ph:0"></div><div class="beam" style="--t:0;--bx:22%;--ph:2.4;opacity:.3"></div>` : ""}
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="${scene.loop ? "fadeout" : ""}" style="position:absolute;inset:0;--out:${(scene.dur - 0.6).toFixed(2)}">
        <div class="body" style="top:${scene.prompt ? 280 : 330}px;right:58px">
          <div class="kicker rise" style="--d:0">${esc(scene.kicker ?? "")}</div>
          <div class="h1 rise" style="--d:.12;font-size:${scene.size ?? 66}px;margin-top:20px">${esc(scene.line)}</div>
          <div class="rise" style="--d:.4;margin-top:34px"><span class="cta" style="font-size:${scene.ctaSize ?? 46}px;padding:12px 22px">${esc(scene.cta)}</span></div>
          ${scene.prompt ? `<div class="prompt rise" data-qa="text" style="--d:.7"><i></i><span>${esc(scene.prompt)}</span></div>` : ""}
        </div>
        <div class="legal rise" style="--d:.7;position:absolute;left:28px;right:72px;bottom:236px">${esc(scene.disclaimer)}</div>
      </div>`;
  }
  throw new Error(`unknown card scene type ${scene.type}`);
}

function captionMarkup(scene) {
  if (!scene.caption) return "";
  return `<div class="cap rise" style="--d:.2"><i></i><div>${scene.captionKicker ? `<b>${esc(scene.captionKicker)}</b>` : ""}<span>${esc(scene.caption)}</span></div></div>`;
}

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// ----------------------------------------------------------------- run
const browser = await chromium.launch({ executablePath: exe });
const context = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: SCALE,
  isMobile: true,
  hasTouch: true,
  locale: sb.htmlLang ?? sb.locale ?? "en",
});
if (flag("block-art")) await context.route(/communitydragon|ddragon/, (route) => route.abort());
const page = await context.newPage();

const ffmpeg = spawn(
  "ffmpeg",
  [
    "-y", "-loglevel", "error",
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
    // The frames are full-range JPEG: say so, and convert to the limited range every player expects.
    "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium", "-r", String(fps),
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart",
    outPath,
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
// A crash in the page code must not leave an encoder running behind it.
process.on("exit", () => ffmpeg.kill("SIGKILL"));
const ffmpegDone = new Promise((resolve, reject) => {
  ffmpeg.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
});

let loadedUrl; // undefined until the first page is set up
async function ensurePage(url) {
  if (loadedUrl === url) return;
  if (url === null) {
    await page.setContent(
      `<!doctype html><html lang="${esc(sb.htmlLang ?? "en")}"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#0b0a10"></body></html>`,
    );
  } else {
    await page.goto(url, { waitUntil: "load", timeout: 180000 });
    await page.waitForTimeout(1200);
  }
  loadedUrl = url;
}

async function mountOverlay(scene, siteHide, siteCss = "") {
  const html =
    (scene.type === "site" ? captionMarkup(scene) : cardScene(scene) + captionMarkup(scene)) +
    `<div class="progress"></div>`;
  await page.evaluate(
    ({ css, html, fontLink, siteHide, siteCss, cjkClass, koClass, color }) => {
      document.getElementById("__ov")?.remove();
      document.getElementById("__ov_css")?.remove();
      document.getElementById("__ov_font")?.remove();
      const style = document.createElement("style");
      style.id = "__ov_css";
      style.textContent = css + (siteHide.length ? `${siteHide.join(",")}{display:none !important}` : "") + siteCss;
      document.head.appendChild(style);
      if (fontLink) {
        const link = document.createElement("link");
        link.id = "__ov_font";
        link.rel = "stylesheet";
        link.href = fontLink;
        document.head.appendChild(link);
      }
      const ov = document.createElement("div");
      ov.id = "__ov";
      if (cjkClass) ov.className = koClass ? "cjk ko" : "cjk";
      if (color) {
        ov.style.setProperty("--accent", color);
        ov.style.setProperty("--subject", color);
      }
      ov.innerHTML = html;
      document.body.appendChild(ov);
      // Counting figures: each shows its full text until its word lights, then counts up from zero.
      const counters = [...ov.querySelectorAll("[data-count]")].map((el) => ({ el, full: el.dataset.count, at: Number(el.dataset.at), dur: Number(el.dataset.dur) }));
      window.__tick = (t) => {
        ov.style.setProperty("--t", String(t));
        for (const c of counters) {
          if (t < c.at) { c.el.textContent = c.full; continue; }
          const p = Math.min(1, (t - c.at) / c.dur);
          const e = 1 - Math.pow(1 - p, 3);
          c.el.textContent = p >= 1 ? c.full : c.full.replace(/\d+(?:\.\d+)?/g, (m) => {
            const decimals = (m.split(".")[1] || "").length;
            const v = Number(m) * e;
            return decimals ? v.toFixed(decimals) : String(Math.round(v));
          });
        }
      };
      // The phone bottom nav and any other fixed bottom bar would sit under the caption.
      for (const el of document.querySelectorAll("body *")) {
        if (ov.contains(el) || el === ov) continue;
        const cs = getComputedStyle(el);
        if (cs.position === "fixed" && el.getBoundingClientRect().bottom >= innerHeight - 2) el.style.display = "none";
      }
    },
    { css: CSS, html, fontLink, siteHide, siteCss, cjkClass: sb.locale !== "en", koClass: sb.locale === "ko", color: scene.color ?? null },
  );
  await page.evaluate(async () => {
    await Promise.all(["800 40px BcDisplay", "700 20px BcDisplay", "600 30px BcBody", "800 30px BcBody"].map((f) => document.fonts.load(f).catch(() => [])));
    await document.fonts.ready;
    // Art: wait for every image, swap failures for a monogram and mark them.
    const imgs = [...document.querySelectorAll("#__ov .art img")];
    await Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; setTimeout(r, 15000); }))));
    const ghosts = [...document.querySelectorAll("#__ov .ghost")];
    await Promise.all(ghosts.map((g) => (g.complete ? Promise.resolve() : new Promise((r) => { g.onload = r; g.onerror = r; setTimeout(r, 15000); }))));
    for (const g of ghosts) if (g.naturalWidth === 0) g.style.visibility = "hidden";
    for (const img of imgs) {
      if (img.naturalWidth === 0) {
        const holder = img.closest(".art");
        holder.dataset.artFailed = "1";
        const mono = document.createElement("div");
        mono.className = "mono";
        mono.textContent = (img.alt || "?").slice(0, 1).toUpperCase();
        img.replaceWith(mono);
        continue;
      }
      // A greyscale icon (white glyph on black) is tinted by the rarity colour; a coloured one is left as it is.
      const holder = img.closest(".art.aug");
      if (!holder) continue;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 24;
        const g = canvas.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, 24, 24);
        const d = g.getImageData(0, 0, 24, 24).data;
        let spread = 0;
        for (let i = 0; i < d.length; i += 4) spread += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
        holder.dataset.artSpread = (spread / (d.length / 4)).toFixed(1);
        if (spread / (d.length / 4) < 14) holder.classList.add("mono");
      } catch {
        /* a cross-origin image cannot be read: leave it untinted */
      }
    }
    // Shrink-to-fit: long names and the quoted text must stay inside their boxes.
    for (const el of document.querySelectorAll("#__ov [data-fit]")) {
      const maxLines = Number(el.dataset.fit);
      let size = parseFloat(getComputedStyle(el).fontSize);
      const lineH = () => parseFloat(getComputedStyle(el).lineHeight) || size;
      let guard = 0;
      while ((el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().height > lineH() * maxLines + 2) && size > 18 && guard++ < 60) {
        size -= 2;
        el.style.fontSize = `${size}px`;
      }
    }
    const box = document.querySelector("#__ov [data-fit-box]");
    if (box) {
      const note = document.querySelector("#__ov .xnote");
      const limit = 960 - 214 - (note ? 40 : 0) - box.getBoundingClientRect().top;
      // Start large so a short quote fills the frame; long ones shrink until they fit.
      let size = Number(box.dataset.fitStart) || 40;
      box.style.fontSize = `${size}px`;
      let guard = 0;
      while ((box.getBoundingClientRect().height > limit || box.scrollWidth > box.clientWidth + 1) && size > 20 && guard++ < 20) {
        size -= 1;
        box.style.fontSize = `${size}px`;
      }
    }
    // A counting figure keeps its final width, so the line does not reflow while it counts.
    for (const el of document.querySelectorAll("#__ov [data-count]")) el.style.minWidth = `${el.getBoundingClientRect().width}px`;
  });
  await page.waitForTimeout(fontLink ? 800 : 100);
}

/** What is wrong with the scene at its final state: overflow, safe-zone breaches, art that did not load. */
async function auditScene(index, scene) {
  const issues = await page.evaluate(
    ({ SAFE }) => {
      const out = { overflow: [], outOfSafeZone: [], art: [] };
      for (const el of document.querySelectorAll("#__ov [data-qa]")) {
        const label = el.dataset.qa === "art" ? `art ${el.dataset.artId}` : (el.textContent || "").trim().slice(0, 40);
        if (el.dataset.qa === "text" && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 4)) out.overflow.push(`${label} (scroll ${el.scrollWidth}x${el.scrollHeight}, box ${el.clientWidth}x${el.clientHeight})`);
        const r = el.getBoundingClientRect();
        if (r.width && (r.left < SAFE.left - 1 || r.right > SAFE.right + 1 || r.top < SAFE.top - 1 || r.bottom > SAFE.bottom + 1)) {
          out.outOfSafeZone.push(`${label} (${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)})`);
        }
        if (el.dataset.qa === "art") out.art.push({ id: el.dataset.artId, via: el.dataset.artVia, ok: el.dataset.artFailed !== "1" && el.dataset.artVia !== "missing" });
      }
      return out;
    },
    { SAFE },
  );
  return { scene: index, type: scene.type, ...issues };
}

let firstFrame = null;
let lastFrame = null;
console.error(`rendering ${frames} frames (${total.toFixed(1)}s at ${fps}fps) -> ${outPath}`);
if (stillsDir) mkdirSync(stillsDir, { recursive: true });
const audits = [];
let frame = 0;
let elapsedScenes = 0;
let sceneIndex = 0;
for (const scene of scenes) {
  const shellUrl =
    scene.type === "site" ? base + scene.path : needsSite ? base + (sb.shellPath ?? scenes.find((s) => s.type === "site")?.path ?? "/") : null;
  await ensurePage(shellUrl);
  await mountOverlay(scene, scene.hide ?? [], scene.css ?? "");

  let y0 = 0;
  let y1 = 0;
  if (scene.type === "site") {
    const target = await page.evaluate(
      ({ selector, offset }) => {
        const el = selector ? document.querySelector(selector) : null;
        return el ? Math.max(0, el.getBoundingClientRect().top + scrollY - offset) : 0;
      },
      { selector: scene.from ?? null, offset: scene.offset ?? 84 },
    );
    y0 = target;
    y1 = target + (scene.scroll ?? 0);
  }

  const sceneFrames = Math.round(scene.dur * fps);
  for (let f = 0; f < sceneFrames; f++, frame++) {
    const t = f / fps;
    const holdStart = scene.hold ?? 0.5;
    const k = scene.type === "site" ? ease(Math.min(1, Math.max(0, (t - holdStart) / Math.max(0.1, scene.dur - holdStart - 0.4)))) : 0;
    const y = y0 + (y1 - y0) * k;
    await page.evaluate(
      ({ t, p, y, site, hideBroken }) => {
        const ov = document.getElementById("__ov");
        window.__tick(t);
        ov.style.setProperty("--p", String(p));
        if (site) {
          window.scrollTo(0, y);
          if (hideBroken) for (const img of document.images) if (img.complete && img.naturalWidth === 0) img.style.visibility = "hidden";
        }
      },
      { t, p: frame / frames, y, site: scene.type === "site", hideBroken: flag("block-art") },
    );
    const buf = await page.screenshot({ type: "jpeg", quality });
    if (frame === 0) firstFrame = buf;
    lastFrame = buf;
    await new Promise((resolve) => (ffmpeg.stdin.write(buf) ? resolve() : ffmpeg.stdin.once("drain", resolve)));
    if (frame % 60 === 0) console.error(`  frame ${frame}/${frames}`);
  }

  // Frame 0 is the empty stage on purpose (the clip loops into it), so a platform that takes it as the cover
  // shows nothing: write the opening scene's poster moment next to the clip.
  if (stillsDir && sceneIndex === 0 && scene.type !== "site") {
    await page.evaluate((t) => window.__tick(t), Math.min(1, Math.max(0.3, scene.dur - 0.2)));
    await page.screenshot({ path: path.join(stillsDir, "..", "cover.png") });
  }

  // Final state of the scene: every animation done, for the audit and the still.
  const finalT = scene.loop ? scene.dur - 0.51 : scene.dur + 5; // a looping card fades out in its last half second
  await page.evaluate((t) => window.__tick(t), finalT);
  audits.push(await auditScene(sceneIndex, scene));
  if (stillsDir) await page.screenshot({ path: path.join(stillsDir, `scene-${String(sceneIndex).padStart(2, "0")}-${scene.type}.png`) });
  elapsedScenes += scene.dur;
  sceneIndex++;
}

// A looping clip must end on its first frame: measure how far the last one is.
let loopDiff = null;
if (scenes.at(-1)?.loop && firstFrame && lastFrame) {
  try {
    loopDiff = await page.evaluate(async ([a, b]) => {
      const load = (b64) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = `data:image/jpeg;base64,${b64}`; });
      const [x, y] = await Promise.all([load(a), load(b)]);
      const pixels = (img) => { const c = document.createElement("canvas"); c.width = 108; c.height = 192; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, 108, 192); return g.getImageData(0, 0, 108, 192).data; };
      const p = pixels(x), q = pixels(y);
      let sum = 0, n = 0;
      for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++, n++) sum += Math.abs(p[i + k] - q[i + k]);
      return sum / n;
    }, [firstFrame.toString("base64"), lastFrame.toString("base64")]);
  } catch {
    loopDiff = null; // a page that forbids data: images cannot measure it
  }
}

ffmpeg.stdin.end();
await ffmpegDone;
await browser.close();
if (reportPath) {
  writeFileSync(
    reportPath,
    JSON.stringify({ storyboard: path.basename(storyboardPath), seconds: Number(elapsedScenes.toFixed(2)), fps, fixtureArt: flag("fixture-art"), loopDiff: loopDiff === null ? null : Number(loopDiff.toFixed(2)), scenes: audits }, null, 2) + "\n",
  );
}
console.error(`done: ${outPath} (${elapsedScenes.toFixed(1)}s)`);
