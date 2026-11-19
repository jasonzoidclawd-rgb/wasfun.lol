import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

/**
 * main has no branch protection and the Mac mini deployed whatever main's head
 * was, without looking at CI (outside audit, 2026-11-18). The deploy now builds
 * a head only when ci.yml recorded it green, or when it is a data commit (the
 * publishers run the same checks before they push) on a green parent.
 */
const root = process.cwd();
const deploy = readFileSync(path.join(root, "deploy/mac-mini/deploy.sh"), "utf-8");
const mark = path.join(root, "deploy/mac-mini/mark-ci-green.sh");
const ciGreen = /ci_green\(\) \{\n[\s\S]*?\n\}\n/.exec(deploy)![0];

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function repo() {
  const dir = mkdtempSync(path.join(tmpdir(), "ci-gate-"));
  dirs.push(dir);
  const sh = (command: string, env: NodeJS.ProcessEnv = {}) =>
    spawnSync("bash", ["-c", command], {
      cwd: dir,
      encoding: "utf-8",
      env: { ...process.env, GIT_DIR: path.join(dir, ".git"), WASFUN_CI_GREEN_DIR: path.join(dir, "green"), ...env },
    });
  sh("git init -q -b main && git config user.email t@t && git config user.name t");
  const commit = (name: string) => {
    writeFileSync(path.join(dir, name), name);
    sh(`git add ${name} && git commit -q -m ${name}`);
    return sh("git rev-parse HEAD").stdout.trim();
  };
  const green = (sha: string) =>
    sh(`CI_GREEN="$WASFUN_CI_GREEN_DIR"\n${ciGreen}\nci_green ${sha}`).status === 0;
  const record = (sha: string, kind = "full") => sh(`bash ${mark} ${sha} ${kind}`);
  return { commit, green, record, sh };
}

describe("Mac mini deploy waits for green CI", () => {
  test("a commit CI recorded is green; one it did not is not", () => {
    const r = repo();
    const a = r.commit("a");
    const b = r.commit("b");
    expect(r.record(a).status).toBe(0);
    expect(r.green(a)).toBe(true);
    expect(r.green(b)).toBe(false);
  });

  test("a data commit is green only while its parent is", () => {
    const r = repo();
    const merge = r.commit("merge");
    const data = r.commit("data");
    r.record(data, "data");
    expect(r.green(data)).toBe(false); // the merge under it has no green CI yet
    r.record(merge);
    expect(r.green(data)).toBe(true);
    const second = r.commit("data2");
    r.record(second, "data");
    expect(r.green(second)).toBe(true);
  });

  test("records in a directory other users can write are not trusted", () => {
    // PR jobs and every other account on the Mini could forge a record in a
    // world-writable directory; only the ci user (and root) may write it.
    const r = repo();
    const a = r.commit("a");
    expect(r.record(a).status).toBe(0);
    const dir = r.sh('printf %s "$WASFUN_CI_GREEN_DIR"').stdout;
    expect(r.sh(`[ -n "$(find "${dir}" -maxdepth 0 -perm -0002)" ]`).status).not.toBe(0);
    r.sh(`chmod 1777 "${dir}"`);
    expect(r.green(a)).toBe(false);
    expect(r.record(a).status).toBe(0); // the next record takes the directory back
    expect(r.green(a)).toBe(true);
  });

  test("the marker refuses anything but a full commit id", () => {
    const r = repo();
    expect(r.record("abc123").status).not.toBe(0);
    expect(r.record("$(touch x)").status).not.toBe(0);
  });

  test("the check runs before anything is built, and --force skips it", () => {
    const gate = deploy.indexOf('! ci_green "$head"');
    expect(gate).toBeGreaterThan(deploy.indexOf("nothing to build"));
    expect(gate).toBeLessThan(deploy.indexOf('git archive "$head"'));
    const line = deploy.slice(deploy.lastIndexOf("\n", gate), deploy.indexOf("\n", gate));
    expect(line).toContain("! $force");
    // waiting is not failing: the next run picks the commit up once CI passes
    const waiting = deploy.slice(gate, deploy.indexOf("fi\n", deploy.indexOf("exit 0", gate)));
    expect(waiting).not.toContain("failed-sha");
    expect(waiting).toContain("exit 0");
  });

  test("ci.yml records a green push to main only after every test job", () => {
    const ci = readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf-8");
    const job = ci.slice(ci.indexOf("  record-green:"));
    expect(job).toContain("needs: [test-and-lint, python-pipeline-tests]");
    expect(job).toContain("github.event_name == 'push' && github.ref == 'refs/heads/main'");
    expect(job).toContain('mark-ci-green.sh "$GITHUB_SHA"');
    // paused pipelines' tests show on every change but hold back no deploy
    expect(ci).toContain("  paused-pipeline-tests:");
    expect(job).not.toContain("paused-pipeline-tests");
  });
});
