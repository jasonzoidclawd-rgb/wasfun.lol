#!/usr/bin/env node
// Load one wasfun.lol page in Chromium the way a visitor does and write what it
// showed: HTTP status, final URL, <html lang>, title, robots, canonical, h1, how
// many elements each --text selector matched and the first one's text, any page
// errors, and a full-page screenshot.
//
//   node .claude/skills/verify-wasfun/scripts/drive.mjs <base-url> <path> <out-dir> \
//     [--text "<css selector>"]... [--click "<css selector>"]... [--width 1440]
//
// Clicks run in order before the capture, so a filter or tab journey is
// "--click 'button[aria-pressed=false]' --text 'main'". Exit code 1 when the
// status is not 2xx, a --text selector matches nothing, or the page threw.
// Evidence lands in <out-dir>/<slug of path>.{json,png}; cleanup never deletes it.
//
// Playwright: the cloud container has it globally. On the Mac mini, run
// `npm i --no-save playwright && npx playwright install chromium` in a scratch
// folder and set NODE_PATH to its node_modules (it is not a site dependency).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const [base, pagePath, outDir, ...rest] = process.argv.slice(2);
if (!base || !pagePath || !outDir) {
  console.error("usage: drive.mjs <base-url> <path> <out-dir> [--text sel]... [--click sel]... [--width N]");
  process.exit(2);
}
const texts = [];
const clicks = [];
let width = 1440;
for (let i = 0; i < rest.length; i += 2) {
  const [flag, value] = [rest[i], rest[i + 1]];
  if (flag === "--text") texts.push(value);
  else if (flag === "--click") clicks.push(value);
  else if (flag === "--width") width = Number(value);
  else throw new Error(`unknown flag ${flag}`);
}

mkdirSync(outDir, { recursive: true });
const slug = pagePath.replace(/[^a-zA-Z0-9-]+/g, "_").replace(/^_|_$/g, "") || "root";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height: 900 } });
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));

const response = await page.goto(new URL(pagePath, base).toString(), { waitUntil: "networkidle" });
for (const selector of clicks) await page.click(selector);
if (clicks.length) await page.waitForLoadState("networkidle");

const attr = (selector, name) => page.locator(selector).first().getAttribute(name).catch(() => null);
const found = {};
for (const selector of texts) {
  const locator = page.locator(selector);
  const count = await locator.count();
  found[selector] = count ? { count, first: (await locator.first().innerText()).trim().slice(0, 2000) } : null;
}
const report = {
  url: page.url(),
  status: response?.status() ?? null,
  lang: await attr("html", "lang"),
  title: await page.title(),
  robots: await attr('meta[name="robots"]', "content"),
  canonical: await attr('link[rel="canonical"]', "href"),
  h1: (await page.locator("h1").allInnerTexts()).map((t) => t.trim()),
  texts: found,
  clicks,
  pageErrors,
  capturedAt: new Date().toISOString(),
};
const shot = path.join(outDir, `${slug}.png`);
await page.screenshot({ path: shot, fullPage: true });
writeFileSync(path.join(outDir, `${slug}.json`), JSON.stringify(report, null, 2) + "\n");
await browser.close();

console.log(JSON.stringify({ ...report, texts: Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v && { count: v.count, first: v.first.slice(0, 120) }])) }, null, 2));
console.log(`evidence: ${shot}`);
const ok = report.status >= 200 && report.status < 300 && Object.values(found).every((v) => v) && !pageErrors.length;
process.exit(ok ? 0 : 1);
