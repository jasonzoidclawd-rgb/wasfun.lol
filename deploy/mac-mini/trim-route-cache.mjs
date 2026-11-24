// Usage: node trim-route-cache.mjs <route-cache dir> <cap in MB>
// Keeps the live release's page cache (.next/server/route-cache) under a size
// cap. Next.js writes every page it serves there and never removes one: 4.6 GB
// in 21 hours on the live release (2026-11-24). Over the cap, the
// oldest-written pages are removed until the cache is at 80% of it; the server
// renders a removed page again (or copies it from the build) on its next
// request, as it does on a fresh release.
//
// A page is <key>.html (.body for a route handler) plus <key>.meta, <key>.rsc
// and <key>.segments/. The .html/.body goes first: without it Next treats the
// page as not cached, never as a page with missing parts.
import { readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const [dir, capArg] = process.argv.slice(2);
const capBytes = Number(capArg) * 1024 * 1024;
if (!dir || capArg === undefined || !Number.isFinite(capBytes) || capBytes < 0) {
  console.error("usage: trim-route-cache.mjs <route-cache dir> <cap in MB>");
  process.exit(2);
}

const files = [];
const walk = (d) => {
  for (const entry of readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.isFile()) {
      const { size, mtimeMs } = statSync(p);
      files.push({ p, size, mtimeMs });
    }
  }
};
try {
  walk(dir);
} catch (err) {
  if (err.code === "ENOENT") process.exit(0);
  throw err;
}

let total = files.reduce((sum, f) => sum + f.size, 0);
if (total <= capBytes) process.exit(0);

const pages = new Map();
for (const f of files) {
  const m = /^(.*)\.(html|body)$/.exec(f.p);
  if (m) pages.set(m[1], { base: m[1], mtimeMs: f.mtimeMs, size: 0 });
}
for (const f of files) {
  const segments = f.p.indexOf(`.segments${path.sep}`);
  const base = segments === -1 ? /^(.*)\.(html|body|meta|rsc)$/.exec(f.p)?.[1] : f.p.slice(0, segments);
  const page = base === undefined ? undefined : pages.get(base);
  if (page) page.size += f.size;
}

const before = total;
let removed = 0;
for (const page of [...pages.values()].sort((a, b) => a.mtimeMs - b.mtimeMs)) {
  if (total <= capBytes * 0.8) break;
  for (const suffix of [".html", ".body", ".meta", ".rsc", ".segments"]) {
    rmSync(page.base + suffix, { recursive: true, force: true });
  }
  total -= page.size;
  removed += 1;
}

const gb = (n) => (n / 1024 ** 3).toFixed(2);
console.log(`page cache ${gb(before)} GB over the ${gb(capBytes)} GB cap: removed ${removed} oldest pages, now ${gb(total)} GB`);
