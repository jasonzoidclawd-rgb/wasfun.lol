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

/**
 * A fake `gh` that logs what it was asked and answers `run list` with a count,
 * or, for the "--limit 1" age query, with the seconds since that workflow's last run.
 */
function run(queued: number, inProgress: number, ages: Record<string, number> = {}, staleQueued = 0) {
  const dir = mkdtempSync(path.join(tmpdir(), "trigger-"));
  dirs.push(dir);
  const log = path.join(dir, "calls.log");
  const gh = path.join(dir, "gh");
  writeFileSync(
    gh,
    `#!/bin/bash
echo "$@" >> "${log}"
if [ "$1 $2" = "run list" ]; then
  case "$*" in
${Object.entries(ages).map(([wf, age]) => `    *"--workflow ${wf} --limit 1"*) echo ${age};;`).join("\n")}
    *"--limit 1"*) echo 999999999;;
    *"--status queued"*"--created"*) echo ${queued};;
    *"--status queued"*) echo ${queued + staleQueued};;
    *) echo ${inProgress};;
  esac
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

  test("a run stuck in the queue for hours does not block dispatch forever", () => {
    // 2026-12-07 19:26Z a Feedback to Issues dispatch stayed "queued" for 5 days; every
    // 30-minute pass then skipped, and a visitor's report waited for GitHub's sparse cron.
    const { result, calls } = run(0, 0, {}, 1);
    expect(result.status).toBe(0);
    expect(calls).toContain("workflow run feedback-to-issues.yml -R jasonzoidclawd-rgb/wasfun.lol --ref main");
    expect(calls).toMatch(/--status queued --created >=\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/);
    expect(result.stdout).toContain("ignoring 1 run(s) queued for over 3 h");
  });

  test("starts the BigQuery mirror at most hourly and the Supabase backup at most daily", () => {
    const due = run(0, 0);
    expect(due.calls).toContain("workflow run bigquery-mirror.yml -R jasonzoidclawd-rgb/wasfun.lol --ref main");
    expect(due.calls).toContain("workflow run supabase-backup.yml -R jasonzoidclawd-rgb/wasfun.lol --ref main");

    const recent = run(0, 0, { "bigquery-mirror.yml": 1800, "supabase-backup.yml": 20 * 3600 });
    expect(recent.result.status).toBe(0);
    expect(recent.calls).toContain("workflow run feedback-to-issues.yml");
    expect(recent.calls).not.toContain("workflow run bigquery-mirror.yml");
    expect(recent.calls).not.toContain("workflow run supabase-backup.yml");

    const later = run(0, 0, { "bigquery-mirror.yml": 3300, "supabase-backup.yml": 23 * 3600 });
    expect(later.calls).toContain("workflow run bigquery-mirror.yml");
    expect(later.calls).toContain("workflow run supabase-backup.yml");
  });

  test("only cheap, safe-anytime workflows are on the list; the long jobs stay on cron", () => {
    const text = readFileSync(script, "utf-8");
    expect(text).toContain("WORKFLOWS=(feedback-to-issues.yml:0 bigquery-mirror.yml:3300 supabase-backup.yml:82800)");
    expect(text).not.toContain("update-data");
    for (const file of ["feedback-to-issues.yml", "bigquery-mirror.yml", "supabase-backup.yml"]) {
      const workflow = readFileSync(path.join(root, ".github/workflows", file), "utf-8");
      expect(workflow).toContain("workflow_dispatch:");
      // A second dispatch while one runs must wait, not run two copies against Supabase.
      if (file !== "feedback-to-issues.yml") expect(workflow).toMatch(/concurrency:\s*\n\s*group:/);
    }
  });

  test("the setup script installs a per-user agent without sudo", () => {
    const setup = readFileSync(path.join(root, "deploy/mac-mini/setup-trigger-workflows.sh"), "utf-8");
    expect(setup).toContain("Library/LaunchAgents");
    expect(setup).not.toMatch(/^\s*sudo /m);
    expect(setup).toContain("StartInterval");
  });
});
