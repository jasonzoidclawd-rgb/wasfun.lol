import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

/**
 * GitHub's cron did not fire for Feedback to Issues for 4 h on 2026-11-27 (and
 * ran the repository's other schedules hours late), so a report could wait
 * hours before it became an issue. The Mini starts that workflow itself.
 */
const root = process.cwd();
const script = path.join(root, "deploy/mac-mini/trigger-workflows.sh");

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A fake `gh` that logs what it was asked and answers `run list` with a count. */
function run(queued: number, inProgress: number) {
  const dir = mkdtempSync(path.join(tmpdir(), "trigger-"));
  dirs.push(dir);
  const log = path.join(dir, "calls.log");
  const gh = path.join(dir, "gh");
  writeFileSync(
    gh,
    `#!/bin/bash
echo "$@" >> "${log}"
if [ "$1 $2" = "run list" ]; then
  case "$*" in *"--status queued"*) echo ${queued};; *) echo ${inProgress};; esac
fi
`,
  );
  chmodSync(gh, 0o755);
  // The script puts /opt/homebrew/bin first; a stub earlier in PATH is found by `command -v` and, via PATH order, by the call.
  const text = readFileSync(script, "utf-8").replace('export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"', `export PATH="${dir}:/usr/bin:/bin"`);
  const copy = path.join(dir, "trigger.sh");
  writeFileSync(copy, text);
  const result = spawnSync("bash", [copy], { encoding: "utf-8" });
  return { result, calls: readFileSync(log, "utf-8") };
}

describe("Mac mini workflow trigger", () => {
  test("starts Feedback to Issues on main when none is queued or running", () => {
    const { result, calls } = run(0, 0);
    expect(result.status).toBe(0);
    expect(calls).toContain("workflow run feedback-to-issues.yml -R jasonzoidclawd-rgb/wasfun.lol --ref main");
  });

  test("does not pile a second run behind one that is queued or running", () => {
    for (const [queued, running] of [
      [1, 0],
      [0, 1],
    ]) {
      const { result, calls } = run(queued, running);
      expect(result.status).toBe(0);
      expect(calls).not.toContain("workflow run");
      expect(result.stdout).toContain("skipping");
    }
  });

  test("only the cheap, safe-anytime workflow is on the list; the long jobs stay on cron", () => {
    const text = readFileSync(script, "utf-8");
    expect(text).toContain("WORKFLOWS=(feedback-to-issues.yml)");
    expect(text).not.toContain("update-data");
    const feedback = readFileSync(path.join(root, ".github/workflows/feedback-to-issues.yml"), "utf-8");
    expect(feedback).toContain("workflow_dispatch:");
  });

  test("the setup script installs a per-user agent without sudo", () => {
    const setup = readFileSync(path.join(root, "deploy/mac-mini/setup-trigger-workflows.sh"), "utf-8");
    expect(setup).toContain("Library/LaunchAgents");
    expect(setup).not.toMatch(/^\s*sudo /m);
    expect(setup).toContain("StartInterval");
  });
});
