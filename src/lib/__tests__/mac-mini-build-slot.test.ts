import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

/**
 * The Mac mini serves the site and runs every CI job, the 5-minute deploy loop
 * and the data refreshes on one 16 GB machine. Measured 2026-11-15: about
 * 592 GB a day written to its SSD, 138 GB of it swap, the rest dominated by
 * `next build` runs that overlapped and reinstalled node_modules each time.
 * These tests pin the three levers that cut that: one build at a time, no
 * build for changes that cannot alter the site, and node_modules restored from
 * a clone instead of reinstalled.
 */
const root = process.cwd();
const lockScript = path.join(root, "deploy/mac-mini/build-lock.sh");
const installScript = path.join(root, "scripts/install-deps.sh");
const changedScript = path.join(root, "scripts/ci-changed-paths.sh");

const dirs: string[] = [];
const tmp = (prefix: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), `${prefix}-`));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const sh = (cwd: string, command: string, env: NodeJS.ProcessEnv = {}) =>
  spawnSync("bash", ["-c", command], { cwd, env: { ...process.env, ...env }, encoding: "utf-8" });

describe("build-lock.sh: one build at a time", () => {
  const env = (dir: string, extra: NodeJS.ProcessEnv = {}) => ({
    WASFUN_BUILD_LOCK_DIR: path.join(dir, "locks"),
    WASFUN_BUILD_LOCK_POLL: "0.2",
    ...extra,
  });
  const run = (dir: string, body: string, extra: NodeJS.ProcessEnv = {}) =>
    new Promise<{ code: number | null; stderr: string }>((resolve) => {
      const child = spawn("bash", [lockScript, "bash", "-c", body], {
        env: { ...process.env, ...env(dir, extra) },
      });
      let stderr = "";
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.on("close", (code) => resolve({ code, stderr }));
    });

  test("two builds take turns", async () => {
    const dir = tmp("lock");
    const log = path.join(dir, "log");
    const build = (name: string) => `echo start-${name} >> ${log}; sleep 1; echo end-${name} >> ${log}`;
    await Promise.all([run(dir, build("a")), run(dir, build("b"))]);
    const lines = readFileSync(log, "utf-8").trim().split("\n");
    expect(lines).toHaveLength(4);
    // Each build ends before the other starts.
    expect(lines[0].replace("start-", "")).toBe(lines[1].replace("end-", ""));
    expect(lines[2].replace("start-", "")).toBe(lines[3].replace("end-", ""));
  }, 20_000);

  test("passes the command's exit status through and frees the lock", async () => {
    const dir = tmp("lock");
    expect((await run(dir, "exit 7")).code).toBe(7);
    expect(existsSync(path.join(dir, "locks", "lock"))).toBe(false);
    expect((await run(dir, "exit 0")).code).toBe(0);
  });

  test("takes over a lock whose holder is gone", async () => {
    const dir = tmp("lock");
    mkdirSync(path.join(dir, "locks"), { recursive: true });
    symlinkSync("999999:ci:0:npm", path.join(dir, "locks", "lock"));
    const result = await run(dir, "true");
    expect(result.code).toBe(0);
    expect(result.stderr).toContain("taking over");
  });

  test("a live holder is not taken over and a timeout fails closed", async () => {
    const dir = tmp("lock");
    const marker = path.join(dir, "command-ran");
    const holder = run(dir, "sleep 4");
    await new Promise((resolve) => setTimeout(resolve, 700));
    const blocked = await run(dir, `echo ran > ${marker}`, { WASFUN_BUILD_LOCK_WAIT: "1" });
    expect(blocked.code).toBe(75);
    expect(blocked.stderr).toContain("refusing to run without the lock");
    expect(existsSync(marker)).toBe(false);
    expect((await holder).code).toBe(0);
  }, 20_000);

  test("an unusable lock directory fails closed", async () => {
    const dir = tmp("lock");
    const marker = path.join(dir, "command-ran");
    writeFileSync(path.join(dir, "locks"), "a file where the directory should be");
    const result = await run(dir, `echo ran > ${marker}`);
    expect(result.code).toBe(75);
    expect(result.stderr).toContain("cannot use");
    expect(existsSync(marker)).toBe(false);
  });

  test("a lock path that cannot be created fails closed", async () => {
    const dir = tmp("lock");
    const marker = path.join(dir, "command-ran");
    mkdirSync(path.join(dir, "locks", "lock"), { recursive: true });
    const result = await run(dir, `echo ran > ${marker}`);
    expect(result.code).toBe(75);
    expect(result.stderr).toContain("cannot create");
    expect(existsSync(marker)).toBe(false);
  });
});

describe("ci-changed-paths.sh: skip the site build only when it cannot change", () => {
  function repo(files: Record<string, string>) {
    const dir = tmp("changed");
    const git = (args: string) => sh(dir, `git ${args}`, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
    git("init -q -b main");
    const write = (name: string, body: string) => {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), body);
    };
    for (const [name, body] of Object.entries(files)) write(name, body);
    git("add -A");
    git("commit -q -m base");
    return {
      dir,
      change: (name: string) => {
        write(name, `${Math.random()}`);
        git("add -A");
        git("commit -q -m change");
        return sh(dir, `bash ${changedScript}`).stdout.trim().split("\n");
      },
    };
  }
  const base = { "README.md": "x", "src/a.ts": "x", "overlay/src/o.ts": "x" };

  test.each([
    ["docs/plan.md", ["web=false", "overlay=false"]],
    [".github/workflows/other.yml", ["web=false", "overlay=false"]],
    ["scripts/some_unrelated.py", ["web=false", "overlay=false"]],
    ["src/a.ts", ["web=true", "overlay=false"]],
    ["public/data/meta.json", ["web=true", "overlay=false"]],
    [".env.production", ["web=true", "overlay=false"]],
    ["package-lock.json", ["web=true", "overlay=false"]],
    ["overlay/src/o.ts", ["web=false", "overlay=true"]],
    [".github/workflows/ci.yml", ["web=true", "overlay=true"]],
  ])("%s", (file, expected) => {
    expect(repo(base).change(file)).toEqual(expected);
  });

  test("anything it cannot work out builds", () => {
    const dir = tmp("changed");
    // Not a repository at all, and a base that does not exist.
    expect(sh(dir, `bash ${changedScript}`).stdout.trim().split("\n")).toEqual(["web=true", "overlay=true"]);
    const { dir: gitDir } = repo(base);
    expect(sh(gitDir, `bash ${changedScript} deadbeef`).stdout.trim().split("\n")).toEqual(["web=true", "overlay=true"]);
  });

  test("covers every path the deploy loop rebuilds on", () => {
    const deploy = readFileSync(path.join(root, "deploy/mac-mini/deploy.sh"), "utf-8");
    const list = /WEB_PATHS=\(([^)]*)\)/.exec(deploy)?.[1] ?? "";
    const deployPaths = list.split(/\s+/).filter(Boolean);
    expect(deployPaths.length).toBeGreaterThan(5);
    const ours = sh(root, `bash ${changedScript} --print-web-paths`).stdout.trim().split("\n");
    expect(deployPaths.filter((p) => !ours.includes(p))).toEqual([]);
  });

  test("the deploy loop rebuilds when a file the site imports from outside src/ changes", () => {
    // /api/overlay/data is built from overlay/scripts/overlay-payload.mjs: a
    // change there alone must still rebuild the site, or it keeps serving the
    // old payload while recording the new commit as deployed.
    const deploy = readFileSync(path.join(root, "deploy/mac-mini/deploy.sh"), "utf-8");
    const deployPaths = (/WEB_PATHS=\(([^)]*)\)/.exec(deploy)?.[1] ?? "").split(/\s+/).filter(Boolean);
    const covered = (file: string) => deployPaths.some((p) => file === p || file.startsWith(`${p}/`));
    const outside = sh(root, `git ls-files src | grep -E '\\.(ts|tsx|mjs)$' | grep -v __tests__ | grep -v '\\.test\\.'`)
      .stdout.trim().split("\n")
      .flatMap((file) => {
        const text = readFileSync(path.join(root, file), "utf-8");
        return [...text.matchAll(/^import[^"']*["'](\.\.\/[^"']+)["']/gm)]
          .map((m) => path.relative(root, path.resolve(path.dirname(path.join(root, file)), m[1])))
          .filter((target) => !target.startsWith("src/"));
      });
    expect(outside).toContain("overlay/scripts/overlay-payload.mjs");
    expect(outside.filter((target) => !covered(target))).toEqual([]);
  });
});

describe("install-deps.sh: node_modules from a clone, not a reinstall", () => {
  function project() {
    const dir = tmp("install");
    const bin = path.join(dir, "bin");
    mkdirSync(bin);
    // A stand-in npm: records each call and writes a tiny node_modules.
    const npm = path.join(bin, "npm");
    writeFileSync(
      npm,
      `#!/bin/bash\necho "npm $*" >> "${dir}/calls"\nrm -rf node_modules\nmkdir -p node_modules/pkg\necho ok > node_modules/pkg/index.js\nln -s pkg node_modules/link\n`,
    );
    chmodSync(npm, 0o755);
    const work = path.join(dir, "work");
    mkdirSync(work);
    writeFileSync(path.join(work, "package-lock.json"), '{"lock":1}');
    const env = {
      PATH: `${bin}:${process.env.PATH}`,
      WASFUN_NODE_MODULES_CACHE: path.join(dir, "cache"),
    };
    const install = (extra: NodeJS.ProcessEnv = {}, args = "") =>
      sh(work, `bash ${installScript} ${args}`, { ...env, ...extra });
    const calls = () => (existsSync(path.join(dir, "calls")) ? readFileSync(path.join(dir, "calls"), "utf-8").trim().split("\n") : []);
    return { dir, work, install, calls };
  }

  test("installs once, then restores the same lockfile from the cache", () => {
    const { work, install, calls } = project();
    expect(install().status).toBe(0);
    expect(calls()).toEqual(["npm ci"]);
    rmSync(path.join(work, "node_modules"), { recursive: true });
    const second = install();
    expect(second.status).toBe(0);
    expect(second.stdout).toContain("restored node_modules from cache");
    expect(calls()).toEqual(["npm ci"]); // npm was not called again
    expect(readFileSync(path.join(work, "node_modules/pkg/index.js"), "utf-8").trim()).toBe("ok");
    // Symlinks inside node_modules (the .bin links) survive the restore.
    expect(readFileSync(path.join(work, "node_modules/link/index.js"), "utf-8").trim()).toBe("ok");
  });

  test("a changed lockfile or different npm arguments install again", () => {
    const { work, install, calls } = project();
    install();
    writeFileSync(path.join(work, "package-lock.json"), '{"lock":2}');
    install();
    install({}, "--include=dev");
    expect(calls()).toEqual(["npm ci", "npm ci", "npm ci --include=dev"]);
  });

  test("WASFUN_NODE_MODULES_CACHE_OFF always runs a plain npm ci", () => {
    const { install, calls } = project();
    install();
    install({ WASFUN_NODE_MODULES_CACHE_OFF: "1" });
    expect(calls()).toEqual(["npm ci", "npm ci"]);
  });

  test("keeps only the newest lockfile entries", () => {
    const { dir, work, install } = project();
    for (let i = 1; i <= 4; i++) {
      writeFileSync(path.join(work, "package-lock.json"), `{"lock":${i}}`);
      install({ WASFUN_NODE_MODULES_KEEP: "2" });
    }
    const entries = sh(dir, `ls -1 cache`).stdout.trim().split("\n");
    expect(entries).toHaveLength(2);
  });

  test("a half-written cache entry is ignored", () => {
    const { dir, work, install, calls } = project();
    install();
    const entries = sh(dir, `ls -1 cache`).stdout.trim().split("\n");
    rmSync(path.join(dir, "cache", entries[0], ".complete"));
    rmSync(path.join(work, "node_modules"), { recursive: true });
    expect(install().status).toBe(0);
    expect(calls()).toEqual(["npm ci", "npm ci"]);
  });
});

describe("io-sampler.py: attributes disk writes to processes", () => {
  test("a process that writes shows up in the report", async () => {
    const dir = tmp("io");
    const sampler = spawn(
      "python3",
      ["-I", path.join(root, "deploy/mac-mini/io-sampler.py"), "--out", path.join(dir, "out"), "--interval", "0.2", "--report-every", "1", "--duration", "6"],
      { stdio: "ignore" },
    );
    const done = new Promise((resolve) => sampler.on("close", resolve));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    // The writer must still be alive at the sampler's next look: a process that
    // starts and exits between two looks loses its writes (the script says so),
    // and a fast dd on macOS does exactly that. Random bytes, so a compressing
    // filesystem cannot make the write smaller.
    const writer = `import os; f = open(${JSON.stringify(path.join(dir, "big"))}, "wb")\nfor _ in range(200): f.write(os.urandom(1 << 20))\nf.flush(); os.fsync(f.fileno())\nimport time; time.sleep(2)`;
    // Run from a file, so the report can name the script and not just "python3".
    const script = path.join(dir, "marker_writer.py");
    writeFileSync(script, writer);
    spawnSync("python3", ["-I", script]);
    await done;
    const report = JSON.parse(readFileSync(path.join(dir, "out", "report.json"), "utf-8"));
    // The sampler sees the whole machine: on the Mini another CI job's
    // `python3 -m unittest` can out-write this one, so look for the writer by name.
    const python = report.top_processes.find((row: { command: string }) => /^python3? marker_writer\.py$/i.test(row.command)); // macOS names the binary "Python"
    expect(python?.gb, JSON.stringify(report.top_processes)).toBeGreaterThan(0.05);
  }, 20_000);
});
