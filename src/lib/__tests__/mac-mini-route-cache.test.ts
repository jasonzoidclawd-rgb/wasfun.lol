import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

/**
 * Next.js writes every page it serves into .next/server/route-cache. On the
 * Mac mini that reached 5.7 GB on the release kept for rollback and 8.7 GB on
 * the live one (2026-11-19), with the drive at 9.5 GB free. The release kept
 * for rollback needs its build, not that cache.
 */
const root = process.cwd();
const script = path.join(root, "deploy/mac-mini/clear-route-cache.sh");

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const release = (releases: string, name: string) => {
  const rel = path.join(releases, name);
  mkdirSync(path.join(rel, ".next/server/route-cache/APP_PAGE"), { recursive: true });
  mkdirSync(path.join(rel, ".next/server/app"), { recursive: true });
  writeFileSync(path.join(rel, ".next/server/route-cache/APP_PAGE/page.html"), "x");
  writeFileSync(path.join(rel, ".next/server/app/page.html"), "build");
  return rel;
};

describe("clear-route-cache.sh", () => {
  test("clears the page cache of every release except the live one, keeping builds", () => {
    const releases = mkdtempSync(path.join(tmpdir(), "releases-"));
    dirs.push(releases);
    const old = release(releases, "20261118T113207Z-aaaa");
    const live = release(releases, "20261118T193954Z-bbbb");

    const run = spawnSync("bash", [script, releases, live], { encoding: "utf-8" });

    expect(run.status, run.stderr).toBe(0);
    expect(existsSync(path.join(old, ".next/server/route-cache"))).toBe(false);
    expect(readFileSync(path.join(old, ".next/server/app/page.html"), "utf-8")).toBe("build");
    expect(existsSync(path.join(live, ".next/server/route-cache/APP_PAGE/page.html"))).toBe(true);
  });

  test("deploy.sh runs it after pruning, with the live release", () => {
    const deploy = readFileSync(path.join(root, "deploy/mac-mini/deploy.sh"), "utf-8");
    const prune = deploy.indexOf('[ "$old" = "$current" ] || rm -rf "$old"');
    const clear = deploy.indexOf('clear-route-cache.sh" "$RELEASES" "$current"');
    expect(prune).toBeGreaterThan(-1);
    expect(clear).toBeGreaterThan(prune);
  });
});

describe("trim-route-cache.mjs", () => {
  const trim = path.join(root, "deploy/mac-mini/trim-route-cache.mjs");
  const MB = 1024 * 1024;

  // One cached page the way Next.js 16.4 lays it out, with the "$" and "!"
  // the real segment paths carry. Returns the files written.
  const page = (cache: string, name: string, mtime: number, mb: number) => {
    const base = path.join(cache, "APP_PAGE/3fed61ac", "$", name);
    const segment = path.join(`${base}.segments`, "$d$locale/augments/!KGxpc3Qp/__PAGE__.segment.rsc");
    mkdirSync(path.dirname(segment), { recursive: true });
    const files = [`${base}.html`, `${base}.rsc`, `${base}.meta`, segment];
    for (const f of files) {
      writeFileSync(f, Buffer.alloc((mb * MB) / 4));
      utimesSync(f, mtime, mtime);
    }
    return files;
  };
  const run = (cache: string, capMb: number) =>
    spawnSync(process.execPath, [trim, cache, String(capMb)], { encoding: "utf-8" });

  test("leaves a cache under the cap alone", () => {
    const cache = mkdtempSync(path.join(tmpdir(), "route-cache-"));
    dirs.push(cache);
    const files = page(cache, "de/augments", 1_000, 1);

    const result = run(cache, 2);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe("");
    expect(files.every((f) => existsSync(f))).toBe(true);
  });

  test("over the cap, removes whole pages oldest-written first until at 80% of it", () => {
    const cache = mkdtempSync(path.join(tmpdir(), "route-cache-"));
    dirs.push(cache);
    // Five 1 MB pages, 5 MB in all, against a 4 MB cap: down to 3.2 MB means
    // the two oldest go.
    const pages = [1, 2, 3, 4, 5].map((age) => page(cache, `p${age}/items`, 1_000 + age, 1));

    const result = run(cache, 4);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/removed 2 oldest pages/);
    for (const files of pages.slice(0, 2)) {
      expect(files.some((f) => existsSync(f))).toBe(false);
      expect(existsSync(files[0].replace(/\.html$/, ".segments"))).toBe(false);
    }
    for (const files of pages.slice(2)) expect(files.every((f) => existsSync(f))).toBe(true);
  });

  test("a release that has no page cache yet is not an error", () => {
    const result = run(path.join(tmpdir(), "no-such-route-cache"), 1);
    expect(result.status, result.stderr).toBe(0);
  });

  test("deploy.sh trims the live release's cache before any run can exit early", () => {
    const deploy = readFileSync(path.join(root, "deploy/mac-mini/deploy.sh"), "utf-8");
    const trimCall = deploy.indexOf('node "$trim" "$CURRENT/.next/server/route-cache"');
    const lockTaken = deploy.indexOf("trap cleanup EXIT");
    const firstExitAfterLock = deploy.indexOf("exit 0", lockTaken);
    expect(trimCall).toBeGreaterThan(lockTaken);
    expect(trimCall).toBeLessThan(firstExitAfterLock);
    expect(deploy).toContain('|| log "WARNING: could not trim the page cache"');
  });
});
