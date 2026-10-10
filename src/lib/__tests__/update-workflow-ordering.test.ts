import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * The 2026-07/09 publishing outage had two causes. One was a source shape
 * change. The other was ordering: the freshness gate ran BEFORE the commit and
 * exited non-zero on drift, so a run that acquired good data but still trailed
 * upstream published nothing — the stale-data detector blocked its own fix.
 */
describe("update-data workflow ordering", () => {
  const workflow = readFileSync(
    path.join(process.cwd(), ".github/workflows/update-data.yml"),
    "utf-8",
  );
  const stepNames = [...workflow.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1].trim());
  const indexOfStep = (fragment: string) =>
    stepNames.findIndex((name) => name.toLowerCase().includes(fragment));

  test("publishes before it evaluates freshness", () => {
    const commit = indexOfStep("commit and push");
    const freshness = indexOfStep("freshness");
    expect(commit).toBeGreaterThanOrEqual(0);
    expect(freshness).toBeGreaterThanOrEqual(0);
    expect(commit).toBeLessThan(freshness);
  });

  test("freshness reporting cannot be skipped by an earlier failure", () => {
    const section = workflow.slice(workflow.indexOf("- name: Report freshness"));
    expect(section).toMatch(/if:\s*always\(\)/);
  });

  test("the tracking issue closes only on a bounded-healthy state", () => {
    // Closing on any statistics lag is what auto-resolved the 59-day outage
    // every single day it continued.
    expect(workflow).toContain('"$healthy" = "yes"');
    expect(workflow).not.toContain('"$status" = "statistics_behind"');
    expect(workflow).toContain("statistics_stale");
  });
});

/**
 * A push made with GITHUB_TOKEN starts no workflows, so a data publisher's
 * commit never gets ci.yml or windows-overlay.yml, yet Vercel deploys it to
 * production. Until 2026-09-29 both publishers pushed after only a subset of
 * those checks. Every workflow that can push must run all of them itself, in
 * the pushing job, where a failed or skipped check also stops the push.
 */
describe("data publishers run normal CI before they push", () => {
  type Step = { name: string; condition?: string; workingDirectory: string; continueOnError: boolean; run: string[] };

  const workflowsDir = path.join(process.cwd(), ".github/workflows");
  const read = (file: string) => readFileSync(path.join(workflowsDir, file), "utf-8");

  // Just enough YAML for these workflows: job ids at 2 spaces, steps at 6,
  // step keys at 8, `run: |` bodies deeper.
  function parseJobs(source: string): Step[][] {
    const jobs: Step[][] = [];
    let steps: Step[] | undefined;
    let block: string[] | undefined;
    for (const raw of source.slice(source.search(/^jobs:/m)).split("\n")) {
      if (block && (raw.trim() === "" || raw.startsWith(" ".repeat(10)))) {
        block.push(raw.trim());
        continue;
      }
      block = undefined;
      if (/^ {2}[\w-]+:\s*$/.test(raw)) jobs.push((steps = []));
      let line = raw;
      if (steps && line.startsWith("      - ")) {
        steps.push({ name: "", workingDirectory: ".", continueOnError: false, run: [] });
        line = " ".repeat(8) + line.slice(8);
      }
      const key = /^ {8}([\w-]+):\s*(.*?)\s*$/.exec(line);
      const step = steps?.at(-1);
      if (!key || !step) continue;
      const [, name, value] = key;
      if (name === "name") step.name = value;
      if (name === "if") step.condition = value;
      if (name === "working-directory") step.workingDirectory = value;
      if (name === "continue-on-error") step.continueOnError = value !== "false";
      if (name === "run") {
        step.run = /^[|>]/.test(value) ? [] : [value];
        if (/^[|>]/.test(value)) block = step.run;
      }
    }
    return jobs;
  }

  const commands = (step: Step) =>
    step.run
      .join("\n")
      .replace(/\\\n/g, " ")
      .split("\n")
      .filter((command) => command && !command.startsWith("#"));
  // `cd scripts && x` and `working-directory: scripts` + `x` are the same check.
  const checkKey = (step: Step, command: string) => {
    const cd = /^cd ([\w./-]+) && (.+)$/.exec(command);
    return cd
      ? `${path.posix.join(step.workingDirectory, cd[1])}: ${cd[2]}`
      : `${step.workingDirectory}: ${command}`;
  };

  // Windows toolchain and packaging only. None of it reads generated data:
  // the one Rust test that does (tests/ocr_corpus.rs) is macOS-only.
  const WINDOWS_ONLY = new Set([
    "Set up Rust",
    "Install NSIS",
    "Run Rust tests",
    "Build Windows installer",
    "Audit packaged artifacts",
  ]);
  const normalCi = [
    ...parseJobs(read("ci.yml")).flat(),
    // Runs for every push that touches data/internal/**.
    ...parseJobs(read("windows-overlay.yml"))
      .flat()
      .filter((step) => !WINDOWS_ONLY.has(step.name)),
  ];
  const required = [...new Set(normalCi.flatMap((step) => commands(step).map((c) => checkKey(step, c))))];

  // The repository's default GITHUB_TOKEN is read-only, so only a workflow
  // that asks for write access can push.
  const writers = readdirSync(workflowsDir).filter(
    (file) => /\.ya?ml$/.test(file) && /contents:\s*write|write-all|\bgit push\b/.test(read(file)),
  );
  // Workflows that publish review files to a throwaway branch nothing is deployed from. They are held
  // to a narrower rule below instead: they may push only that branch, never a branch Vercel builds.
  const REVIEW_BRANCH_ONLY: Record<string, string> = { "shorts.yml": "shorts-preview" };
  const publishers = writers.filter((file) => !(file in REVIEW_BRANCH_ONLY));

  test("finds the normal-CI checks and the publishers", () => {
    expect(required).toEqual(
      expect.arrayContaining([
        ".: npm run lint",
        'scripts: python3 -m unittest discover -p "test_*.py"',
        "overlay: npm run audit:windows-artifact",
      ]),
    );
    expect(required).not.toContain("overlay/src-tauri: cargo test");
    expect(publishers).toEqual(expect.arrayContaining(["update-data.yml", "update-pbe-preview.yml"]));
  });

  test.each(publishers)("%s runs every normal-CI check before it pushes", (file) => {
    const pushes = (step: Step) => commands(step).some((c) => /\bgit push\b/.test(c));
    const pushingJobs = parseJobs(read(file)).filter((steps) => steps.some(pushes));
    expect(pushingJobs).toHaveLength(1);
    const steps = pushingJobs[0];
    const pushAt = steps.findIndex(pushes);
    const push = steps[pushAt];

    expect(push.condition ?? "").not.toMatch(/always\(\)|failure\(\)|cancelled\(\)/);
    for (const command of commands(push).filter((c) => /\bgit push\b/.test(c))) {
      expect(command).not.toMatch(/\s(-f|--force\S*)(\s|$)|\s\+\S/);
    }

    // A check counts only if it runs whenever the push does and its failure
    // fails the job.
    const enforced = steps
      .slice(0, pushAt)
      .filter((step) => !step.continueOnError && [undefined, push.condition].includes(step.condition))
      .filter((step) => !commands(step).some((c) => /^set \+e\b/.test(c)))
      .flatMap((step) => commands(step).map((c) => checkKey(step, c)));
    expect(required.filter((check) => !enforced.includes(check))).toEqual([]);
  });
});

describe("review-branch workflows push only their own branch", () => {
  const workflowsDir = path.join(process.cwd(), ".github/workflows");
  const read = (file: string) => readFileSync(path.join(workflowsDir, file), "utf-8");
  const REVIEW_BRANCH_ONLY: Record<string, string> = { "shorts.yml": "shorts-preview" };

  test.each(Object.entries(REVIEW_BRANCH_ONLY))("%s pushes only %s, and without starting CI", (file, branch) => {
    const source = read(file);
    const pushes = source.split("\n").filter((line) => /\bgit push\b/.test(line));
    expect(pushes.length).toBeGreaterThan(0);
    for (const line of pushes) expect(line).toMatch(new RegExp(`HEAD:${branch}\\s*$`));
    // Nothing may name a branch that production or normal CI follows.
    expect(source).not.toMatch(/HEAD:(main|master)\b|refs\/heads\/(main|master)\b/);
    expect(source).toContain("[skip ci]");
  });
});
