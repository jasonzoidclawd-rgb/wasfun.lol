import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

/**
 * Full-zone Cloudflare purges on every deploy flush Googlebot's cached pages
 * whenever several PRs merge in one day (2026-11-15 profit plan step 1).
 * deploy.sh keeps previous releases' .next/static chunks for 3 days so cached
 * HTML stays valid between purges; should_purge_cf limits routine full purges
 * to at most once per WASFUN_CF_PURGE_MIN_INTERVAL_SEC while still purging
 * immediately on --force, data/patch refreshes, or cache/config path changes.
 */
const root = process.cwd();
const deployPath = path.join(root, "deploy/mac-mini/deploy.sh");

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function extractPurgeHelpers() {
  const deploy = readFileSync(deployPath, "utf-8");
  const pathsLine = /CF_IMMEDIATE_PURGE_PATHS=\([\s\S]*?\)\n/.exec(deploy)?.[0];
  const fn = /should_purge_cf\(\) \{\n[\s\S]*?\n\}\n/.exec(deploy)?.[0];
  return { deploy, pathsLine, fn };
}

function repo() {
  const dir = mkdtempSync(path.join(tmpdir(), "cf-purge-"));
  dirs.push(dir);
  const sh = (command: string, env: NodeJS.ProcessEnv = {}) =>
    spawnSync("bash", ["-c", command], {
      cwd: dir,
      encoding: "utf-8",
      env: { ...process.env, GIT_DIR: path.join(dir, ".git"), ...env },
    });
  sh("git init -q -b main && git config user.email t@t && git config user.name t");
  const commitIn = (file: string, content = file) => {
    sh(`mkdir -p "${path.dirname(file)}"`);
    writeFileSync(path.join(dir, file), content);
    sh(`git add "${file}" && git commit -q -m "${file}"`);
    return sh("git rev-parse HEAD").stdout.trim();
  };
  const check = (opts: {
    force: boolean;
    prev: string;
    head: string;
    lastPurge?: string;
    now: number;
    minInterval?: number;
  }) => {
    const { pathsLine, fn } = extractPurgeHelpers();
    if (!pathsLine || !fn) {
      return { status: 99, stdout: "", stderr: "missing should_purge_cf or CF_IMMEDIATE_PURGE_PATHS" };
    }
    const script = [
      pathsLine,
      fn,
      `should_purge_cf "${opts.force ? "true" : "false"}" "${opts.prev}" "${opts.head}" "${opts.lastPurge ?? ""}" "${opts.now}" "${opts.minInterval ?? 21600}"`,
    ].join("\n");
    return sh(script);
  };
  return { commitIn, check };
}

describe("Mac mini deploy Cloudflare cache purge control", () => {
  test("deploy.sh defines CF_IMMEDIATE_PURGE_PATHS, should_purge_cf, and records last-cf-purge", () => {
    const { deploy, pathsLine, fn } = extractPurgeHelpers();
    expect(pathsLine).toBeTruthy();
    expect(fn).toBeTruthy();
    expect(deploy).toContain('WASFUN_CF_PURGE_MIN_INTERVAL_SEC');
    expect(deploy).toContain('$STATE/last-cf-purge');
    expect(deploy).toContain('should_purge_cf "$force" "$deployed" "$head"');
  });

  test("purges when no previous purge timestamp exists", () => {
    const r = repo();
    const a = r.commitIn("src/a.ts", "1");
    const b = r.commitIn("src/a.ts", "2");
    const res = r.check({ force: false, prev: a, head: b, lastPurge: "", now: 1_700_000_000 });
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe("first-purge");
  });

  test("skips full purge on routine code deploys inside the cooldown window", () => {
    const r = repo();
    const a = r.commitIn("src/components/Card.tsx", "1");
    const b = r.commitIn("src/components/Card.tsx", "2");
    const now = 1_700_000_000;
    const res = r.check({
      force: false,
      prev: a,
      head: b,
      lastPurge: String(now - 3600), // 1h ago < 6h cooldown
      now,
      minInterval: 21600,
    });
    expect(res.status).toBe(1);
  });

  test("purges once the cooldown window has elapsed", () => {
    const r = repo();
    const a = r.commitIn("src/components/Card.tsx", "1");
    const b = r.commitIn("src/components/Card.tsx", "2");
    const now = 1_700_000_000;
    const res = r.check({
      force: false,
      prev: a,
      head: b,
      lastPurge: String(now - 21600), // exactly 6h ago
      now,
      minInterval: 21600,
    });
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe("interval-elapsed");
  });

  test("always purges on --force even inside the cooldown window", () => {
    const r = repo();
    const a = r.commitIn("src/components/Card.tsx", "1");
    const b = r.commitIn("src/components/Card.tsx", "2");
    const now = 1_700_000_000;
    const res = r.check({
      force: true,
      prev: a,
      head: b,
      lastPurge: String(now - 60),
      now,
      minInterval: 21600,
    });
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe("forced");
  });

  test("purges immediately when data publish or cache/env config paths change", () => {
    const now = 1_700_000_000;
    for (const file of [
      "public/data/pipeline-status.json",
      ".env.production",
      "next.config.ts",
      "src/proxy.ts",
      "public/robots.txt",
      "public/ads.txt",
    ]) {
      const r = repo();
      const a = r.commitIn("src/a.ts", "1");
      const b = r.commitIn(file, "changed");
      const res = r.check({
        force: false,
        prev: a,
        head: b,
        lastPurge: String(now - 60),
        now,
        minInterval: 21600,
      });
      expect(res.status, file).toBe(0);
      expect(res.stdout.trim(), file).toBe("immediate-path");
    }
  });

  test("interval 0 restores purge on every deploy", () => {
    const r = repo();
    const a = r.commitIn("src/a.ts", "1");
    const b = r.commitIn("src/a.ts", "2");
    const now = 1_700_000_000;
    const res = r.check({
      force: false,
      prev: a,
      head: b,
      lastPurge: String(now - 5),
      now,
      minInterval: 0,
    });
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe("cooldown-off");
  });
});
