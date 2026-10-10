#!/usr/bin/env node
// Renders a vertical (1080x1920) short from a storyboard: real wasfun.lol pages
// captured in a phone viewport, plus typographic cards in the site's Broadcast
// look. Frames are deterministic (animations are scrubbed, not played), so the
// same storyboard always renders the same video.
//
//   node scripts/shorts/render-short.mjs storyboard.json out.mp4 [--base http://localhost:3100]
//        [--exe /opt/pw-browsers/chromium] [--fps 30] [--block-art] [--jpeg-quality 90]
//
// --block-art   abort CommunityDragon/Data Dragon requests (use where they are
//               unreachable; broken icons are then hidden instead of shown).
// Needs: node 20+, ffmpeg on PATH, and playwright (not a repo dependency):
//   npm i --no-save playwright   (browsers: set --exe to an installed Chromium or run `npx playwright install chromium`)
// Storyboards come from scripts/shorts/make-storyboard.ts.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.error("playwright is not installed. Run: npm i --no-save playwright");
  process.exit(2);
}

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const VALUE_OPTS = new Set(["--base", "--exe", "--fps", "--jpeg-quality"]);
const positional = argv.filter((a, i) => !a.startsWith("--") && !VALUE_OPTS.has(argv[i - 1]));
const [storyboardPath, outPath] = positional;
if (!storyboardPath || !outPath) {
  console.error("usage: render-short.mjs storyboard.json out.mp4 [--base URL] [--block-art]");
  process.exit(2);
}

const sb = JSON.parse(readFileSync(storyboardPath, "utf8"));
const base = (opt("base", "http://localhost:3100")).replace(/\/$/, "");
const exe = opt("exe", process.env.CHROMIUM_PATH || undefined);
const fps = Number(opt("fps", sb.fps ?? 30));
const quality = Number(opt("jpeg-quality", 90));
const W = 540;
const H = 960;
const SCALE = 2; // 540x960 CSS px at 2x = 1080x1920 output

const scenes = sb.scenes;
const total = scenes.reduce((sum, s) => sum + s.dur, 0);
const frames = Math.round(total * fps);

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------------------------------------------------------------- overlay css
const FONT_FAMILIES = {
  en: "",
  "zh-TW": "Noto+Sans+TC:wght@500;800",
  "zh-CN": "Noto+Sans+SC:wght@500;800",
  ja: "Noto+Sans+JP:wght@500;800",
  ko: "Noto+Sans+KR:wght@500;800",
};
const CJK_STACK = {
  en: "",
  "zh-TW": '"Noto Sans TC",',
  "zh-CN": '"Noto Sans SC",',
  ja: '"Noto Sans JP",',
  ko: '"Noto Sans KR",',
};
const cjk = CJK_STACK[sb.locale] ?? "";
const fontLink = FONT_FAMILIES[sb.locale]
  ? `https://fonts.googleapis.com/css2?family=${FONT_FAMILIES[sb.locale]}&display=swap`
  : null;

const CSS = `
nextjs-portal, [data-nextjs-toast], [data-nextjs-dev-tools-button] { display: none !important; }
#__ov { --t: 0; position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden;
  font-family: var(--font-display), "Barlow Condensed", ${cjk} system-ui, sans-serif; color: #f4f2f7; }
#__ov * { box-sizing: border-box; }
.rise { animation: rise .55s cubic-bezier(.2,.8,.2,1) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
.slide { animation: slide .5s cubic-bezier(.2,.8,.2,1) both paused; animation-delay: calc((var(--d, 0) - var(--t)) * 1s); }
@keyframes rise { from { opacity: 0; transform: translateY(26px); } to { opacity: 1; transform: none; } }
@keyframes slide { from { opacity: 0; transform: translateX(-60px); } to { opacity: 1; transform: none; } }
.card { position: absolute; inset: 0; background:
  radial-gradient(120% 55% at 0% 0%, oklch(0.74 0.19 295 / .26), transparent 62%),
  radial-gradient(90% 45% at 100% 100%, oklch(0.74 0.19 295 / .12), transparent 60%), #0b0a10; }
.brand { position: absolute; left: 28px; top: 28px; display: flex; align-items: center; gap: 10px;
  font: 800 26px/1 var(--font-display), "Barlow Condensed", sans-serif; letter-spacing: .02em; text-transform: uppercase; }
.brand i { width: 16px; height: 16px; background: oklch(0.74 0.19 295); display: block; }
.kicker { font: 700 22px/1 var(--font-display), "Barlow Condensed", sans-serif; letter-spacing: .16em; text-transform: uppercase;
  color: oklch(0.74 0.19 295); }
.h1 { font-weight: 800; text-transform: uppercase; line-height: .9; letter-spacing: .005em; }
.sub { color: #b9b3c6; line-height: 1.35; font-weight: 500; }
.body { position: absolute; left: 28px; right: 72px; }
.row { display: grid; grid-template-columns: 8px minmax(0,1fr) auto; align-items: center; gap: 16px;
  height: 104px; padding: 0 20px 0 0; background: #13111b; border: 1px solid #221e2e; margin-bottom: 14px; }
.row .bar { align-self: stretch; }
.row .nm { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-weight: 800; text-transform: uppercase; font-size: 38px; line-height: 1.02; letter-spacing: .01em; }
.cjk .row .nm { font-size: 32px; }
.cjk .h1 { line-height: 1.14; }
.h1, .nm, .cap span { text-wrap: balance; }
.cjk .cap span { font-size: 33px; line-height: 1.12; }
.row .rt { display: block; margin-top: 8px; font: 700 15px/1 var(--font-display), "Barlow Condensed", sans-serif; letter-spacing: .14em; text-transform: uppercase; color: #8d86a0; }
.tag { font: 800 17px/1 var(--font-display), "Barlow Condensed", sans-serif; letter-spacing: .08em; text-transform: uppercase;
  padding: 8px 10px; border: 1.5px solid; white-space: nowrap; }
.row .val { font: 800 26px/1.05 var(--font-display), "Barlow Condensed", sans-serif; letter-spacing: .01em; text-align: right; white-space: nowrap; color: #f4f2f7; }
.tag.new { color: #22c55e; border-color: #22c55e66; }
.tag.gone { color: #ef4444; border-color: #ef444466; }
.tag.changed { color: oklch(0.74 0.19 295); border-color: oklch(0.74 0.19 295 / .5); }
.cap { position: absolute; left: 28px; right: 72px; bottom: 236px; display: grid; grid-template-columns: 8px minmax(0,1fr); gap: 16px;
  background: rgba(11,10,16,.88); padding: 18px 20px 18px 0; backdrop-filter: blur(6px); }
.cap i { background: oklch(0.74 0.19 295); display: block; }
.cap b { display: block; font: 700 18px/1 var(--font-display), "Barlow Condensed", sans-serif; letter-spacing: .16em; text-transform: uppercase; color: oklch(0.74 0.19 295); }
.cap span { display: block; margin-top: 9px; font-weight: 800; font-size: 38px; line-height: 1.02; text-transform: uppercase; }
.cta { display: inline-block; background: oklch(0.74 0.19 295); color: #0b0a10; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; }
.legal { color: #8d86a0; line-height: 1.4; font: 500 12px/1.4 system-ui, sans-serif; }
.progress { position: absolute; left: 0; top: 0; height: 5px; width: calc(var(--p, 0) * 100%); background: oklch(0.74 0.19 295); }
`;

const RARITY = {
  silver: { color: "#c9ced8", label: "silver" },
  gold: { color: "#f2b84b", label: "gold" },
  prismatic: { color: "#c58bff", label: "prismatic" },
};

// ------------------------------------------------------------- scene markup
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
  if (scene.type === "list") {
    const rows = scene.items
      .map((item, i) => {
        const r = RARITY[item.rarity] ?? null;
        const right = item.value
          ? `<div class="val">${esc(item.value)}</div>`
          : item.tag
            ? `<div class="tag ${esc(item.tagKind ?? "changed")}">${esc(item.tag)}</div>`
            : "";
        const sub = item.sub ?? item.rarityLabel;
        return `<div class="row slide" style="--d:${0.4 + i * 0.32}">
          <div class="bar" style="background:${r ? r.color : "oklch(0.74 0.19 295)"}"></div>
          <div style="min-width:0"><span class="nm">${esc(item.name)}</span>${sub ? `<span class="rt">${esc(sub)}</span>` : ""}</div>
          ${right}
        </div>`;
      })
      .join("");
    return `
      <div class="card"></div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="body" style="top:170px">
        <div class="kicker rise" style="--d:0">${esc(scene.kicker)}</div>
        <div class="h1 rise" style="--d:.1;font-size:${scene.size ?? 64}px;margin:18px 0 34px">${esc(scene.title)}</div>
        ${rows}
        ${scene.note ? `<div class="sub rise" style="--d:${0.6 + scene.items.length * 0.32};margin-top:18px;font-size:20px">${esc(scene.note)}</div>` : ""}
      </div>`;
  }
  if (scene.type === "end") {
    return `
      <div class="card"></div>
      <div class="brand"><i></i>wasfun.lol</div>
      <div class="body" style="top:330px;right:36px">
        <div class="kicker rise" style="--d:0">${esc(scene.kicker ?? "")}</div>
        <div class="h1 rise" style="--d:.12;font-size:${scene.size ?? 66}px;margin-top:20px">${esc(scene.line)}</div>
        <div class="rise" style="--d:.4;margin-top:34px"><span class="cta" style="font-size:46px;padding:12px 22px">${esc(scene.cta)}</span></div>
      </div>
      <div class="legal rise" style="--d:.7;position:absolute;left:28px;right:72px;bottom:236px">${esc(scene.disclaimer)}</div>`;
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
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium", "-r", String(fps),
    "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart",
    outPath,
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
const ffmpegDone = new Promise((resolve, reject) => {
  ffmpeg.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
});

let loadedUrl = null;
async function ensurePage(url) {
  if (loadedUrl === url) return;
  await page.goto(url, { waitUntil: "load", timeout: 180000 });
  await page.waitForTimeout(1200);
  loadedUrl = url;
}

async function mountOverlay(scene, siteHide) {
  const html =
    (scene.type === "site" ? captionMarkup(scene) : cardScene(scene) + captionMarkup(scene)) +
    `<div class="progress"></div>`;
  await page.evaluate(
    ({ css, html, fontLink, siteHide, cjkClass }) => {
      document.getElementById("__ov")?.remove();
      document.getElementById("__ov_css")?.remove();
      document.getElementById("__ov_font")?.remove();
      const style = document.createElement("style");
      style.id = "__ov_css";
      style.textContent = css + (siteHide.length ? `${siteHide.join(",")}{display:none !important}` : "");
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
      if (cjkClass) ov.className = "cjk";
      ov.innerHTML = html;
      document.body.appendChild(ov);
      // The phone bottom nav and any other fixed bottom bar would sit under the caption.
      for (const el of document.querySelectorAll("body *")) {
        if (ov.contains(el) || el === ov) continue;
        const cs = getComputedStyle(el);
        if (cs.position === "fixed" && el.getBoundingClientRect().bottom >= innerHeight - 2) el.style.display = "none";
      }
    },
    { css: CSS, html, fontLink, siteHide, cjkClass: sb.locale !== "en" },
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(fontLink ? 800 : 100);
}

console.error(`rendering ${frames} frames (${total.toFixed(1)}s at ${fps}fps) -> ${outPath}`);
let frame = 0;
let elapsedScenes = 0;
for (const scene of scenes) {
  const shellPath = scene.type === "site" ? scene.path : (sb.shellPath ?? scenes.find((s) => s.type === "site")?.path ?? "/");
  await ensurePage(base + shellPath);
  await mountOverlay(scene, scene.hide ?? []);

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
        ov.style.setProperty("--t", String(t));
        ov.style.setProperty("--p", String(p));
        if (site) {
          window.scrollTo(0, y);
          if (hideBroken) for (const img of document.images) if (img.complete && img.naturalWidth === 0) img.style.visibility = "hidden";
        }
      },
      { t, p: frame / frames, y, site: scene.type === "site", hideBroken: flag("block-art") },
    );
    const buf = await page.screenshot({ type: "jpeg", quality });
    await new Promise((resolve) => (ffmpeg.stdin.write(buf) ? resolve() : ffmpeg.stdin.once("drain", resolve)));
    if (frame % 60 === 0) console.error(`  frame ${frame}/${frames}`);
  }
  elapsedScenes += scene.dur;
}

ffmpeg.stdin.end();
await ffmpegDone;
await browser.close();
console.error(`done: ${outPath} (${elapsedScenes.toFixed(1)}s)`);
