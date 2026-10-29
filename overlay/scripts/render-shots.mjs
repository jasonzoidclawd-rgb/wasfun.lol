#!/usr/bin/env node
// Renders the overlay pictures the website's /overlay page and home strip show,
// from the real Badge component (src/shots/, served by `vite dev`) over
// stand-in cards. No game art; the numbers are samples, and the site captions
// them so. Writes ../public/overlay/shots/:
//   cards.webp            the three cards without the overlay (no text, one file)
//   <locale>/badges.webp  the same cards with their badges, labels in that language
//   <locale>/badge.webp   the middle card's badge alone, at twice the pixels, for reading
//   <locale>/reroll.mp4   a reroll replacing the third card, 4.4 s, loops
//
// Needs Playwright with Chromium and ffmpeg (libx264, libwebp) on PATH:
//   cd overlay && node scripts/render-shots.mjs [locale ...]
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const overlayDir = path.resolve(here, "..");
const outDir = path.resolve(overlayDir, "../public/overlay/shots");
const LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "es", "fr", "pl", "pt-BR", "ru", "tr", "vi"];
const PORT = 1431;
// The page is a 1920 x 1080 game window; the pictures keep the cards and badges only.
const VIEW = { width: 1920, height: 1080 };
const CROP = { x: 380, y: 40, width: 1160, height: 840 };
const OUT_WIDTH = 1160;

const wanted = process.argv.slice(2);
const locales = wanted.length ? LOCALES.filter((l) => wanted.includes(l)) : LOCALES;

function startVite() {
  // vite's own entry, not npx: killing an npx wrapper leaves the server running.
  const bin = path.join(overlayDir, "node_modules/vite/bin/vite.js");
  const vite = spawn(process.execPath, [bin, "--port", String(PORT), "--strictPort"], { cwd: overlayDir, stdio: ["ignore", "pipe", "inherit"] });
  return new Promise((resolve, reject) => {
    vite.stdout.on("data", (chunk) => {
      if (String(chunk).includes(`localhost:${PORT}`)) resolve(vite);
    });
    vite.on("exit", (code) => reject(new Error(`vite exited ${code}`)));
  });
}

const url = (scene) => `http://localhost:${PORT}/shots.html?scene=${scene}`;

async function still(browser, locale, scene, file) {
  const page = await browser.newPage({ viewport: VIEW, locale });
  await page.goto(url(scene), { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800); // the cards' slide-in
  const png = path.join(mkdtempSync(path.join(tmpdir(), "shot-")), "shot.png");
  await page.screenshot({ path: png, clip: CROP });
  await page.close();
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-vf", `scale=${OUT_WIDTH}:-2`, "-c:v", "libwebp", "-quality", "86", file]);
}

async function closeUp(browser, locale, file) {
  const page = await browser.newPage({ viewport: VIEW, locale, deviceScaleFactor: 2 });
  await page.goto(url("badges"), { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  // the middle card's badge: its letter frame and its rates panel
  const box = await page.evaluate(() => {
    const badge = document.querySelectorAll(".badge")[1];
    const rects = [...badge.querySelectorAll(".badge-frame, .badge-stats")].map((el) => el.getBoundingClientRect());
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    return { left, top, right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(...rects.map((r) => r.bottom)) };
  });
  const pad = 16;
  const clip = { x: box.left - pad, y: box.top - pad, width: box.right - box.left + 2 * pad, height: box.bottom - box.top + 2 * pad };
  const png = path.join(mkdtempSync(path.join(tmpdir(), "shot-")), "badge.png");
  await page.screenshot({ path: png, clip });
  await page.close();
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-c:v", "libwebp", "-quality", "90", file]);
}

async function reroll(browser, locale, file) {
  const videoDir = mkdtempSync(path.join(tmpdir(), "shot-video-"));
  const context = await browser.newContext({ viewport: VIEW, locale, recordVideo: { dir: videoDir, size: VIEW } });
  const page = await context.newPage();
  const opened = Date.now();
  await page.goto(url("reroll"), { waitUntil: "networkidle" });
  const loaded = (Date.now() - opened) / 1000;
  await page.waitForTimeout(5200);
  await context.close();
  const [webm] = readdirSync(videoDir).filter((f) => f.endsWith(".webm"));
  // Start once the cards have landed: the reroll comes 2 s after load, so ~1.5 s of the first screen.
  const start = (loaded + 0.5).toFixed(2);
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-ss", start, "-t", "4.4", "-i", path.join(videoDir, webm),
    "-vf", `crop=${CROP.width}:${CROP.height}:${CROP.x}:${CROP.y},scale=${OUT_WIDTH}:-2,fps=30`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", "-preset", "slow", "-movflags", "+faststart", "-an", file,
  ]);
  rmSync(videoDir, { recursive: true, force: true });
}

const vite = await startVite();
const browser = await chromium.launch();
try {
  mkdirSync(outDir, { recursive: true });
  if (!wanted.length) await still(browser, "en", "cards", path.join(outDir, "cards.webp"));
  for (const locale of locales) {
    const dir = path.join(outDir, locale);
    mkdirSync(dir, { recursive: true });
    await still(browser, locale, "badges", path.join(dir, "badges.webp"));
    await closeUp(browser, locale, path.join(dir, "badge.webp"));
    await reroll(browser, locale, path.join(dir, "reroll.mp4"));
    console.log(`rendered ${locale}`);
  }
} finally {
  await browser.close();
  vite.kill();
}
