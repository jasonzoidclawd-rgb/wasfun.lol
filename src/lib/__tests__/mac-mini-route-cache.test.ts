import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
