#!/usr/bin/env node
/**
 * Capture the Pick screen for a short: tap three cards and save a full-page
 * screenshot of every state, with the tapped buttons' positions, for
 * scripts/shorts_render.py to animate ("screen" scenes).
 *
 *   node scripts/shorts_capture_pick.mjs <pick url> <rarity> <out dir> <card name> <card name> <card name>
 *   e.g. https://wasfun.lol/zh-TW/pick/tristana prismatic out/ 大法師 無限循環 拔劍吧
 *
 * Needs the `playwright` package (not a dependency of the site: install it
 * in the folder you run this from). The page is captured 1080 px wide (450 CSS px at 2.4x).
 * Shorts never show an augment's win rate (docs/shorts/voice.zh-TW.md), so the
 * rate line under each chosen card is hidden before capturing; grades stay.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// playwright is installed where this is run from, not in the site's node_modules
const { chromium } = createRequire(path.join(process.cwd(), "shorts.js"))("playwright");

const DPR = 2.4;
const HIDE = `
  section[aria-labelledby="pick-take"] li div.mt-1 > span.text-xs { display: none !important; }
  /* fixed bars land in the middle of a full-page screenshot */
  body > header.sticky, header.sticky.top-0, nav.fixed, .fixed.inset-x-0 { display: none !important; }
  nextjs-portal { display: none !important; }
`;

async function main() {
  const [url, rarity, out, ...names] = process.argv.slice(2);
  if (!url || !rarity || !out || names.length !== 3) {
    console.error("usage: shorts_capture_pick.mjs <pick url> <rarity> <out dir> <name> <name> <name>");
    process.exit(2);
  }
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 450, height: 800 },
    deviceScaleFactor: DPR,
    isMobile: true,
    hasTouch: true,
    locale: new URL(url).pathname.split("/")[1] || "en",
  });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });
  await page.addStyleTag({ content: HIDE });
  await page.click(`#pick-tab-${rarity}`);
  await page.waitForTimeout(400);

  const box = async (locator) => {
    const b = await locator.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
    });
    return { x: b.x * DPR, y: b.y * DPR, w: b.w * DPR, h: b.h * DPR };
  };
  const shot = async (index) => {
    const image = `state${index}.png`;
    await page.screenshot({ path: path.join(out, image), fullPage: true });
    return image;
  };

  const states = [await shot(0)];
  const taps = [];
  for (const [index, name] of names.entries()) {
    const button = page.locator("ul#pick-grid button", { hasText: name }).first();
    if ((await button.count()) === 0) throw new Error(`no card named ${name} under ${rarity}`);
    const before = await box(button);
    await button.click();
    await page.waitForTimeout(400);
    taps.push({ name, before, after: await box(button) });
    states.push(await shot(index + 1));
  }
  const take = page.locator('section[aria-labelledby="pick-take"]');
  const verdict = (await take.locator("ol li").first().innerText()).split("\n").map((s) => s.trim()).filter(Boolean);
  const manifest = { url, rarity, width: Math.round(450 * DPR), states, taps, take: await box(take), verdict };
  fs.writeFileSync(path.join(out, "capture.json"), JSON.stringify(manifest, null, 2));
  console.log(`captured ${states.length} states; verdict: ${verdict.join(" / ")}`);
  await browser.close();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
