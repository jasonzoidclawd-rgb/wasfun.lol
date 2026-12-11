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

  test("one run opens at most one tracking issue", () => {
    // #359 and #360 (2026-11-14): the freshness step opened an issue, then
    // "Notify on failure" listed issues before GitHub indexed it and opened another.
    expect(workflow).toMatch(/echo "issue=\$existing" >> "\$GITHUB_OUTPUT"/);
    const notify = workflow.slice(workflow.indexOf("- name: Notify on failure"));
    expect(notify).toContain("steps.freshness.outputs.issue");
  });
});

/**
 * A push made with GITHUB_TOKEN starts no workflows, so a data publisher's
 * commit never gets ci.yml or overlay-builds.yml, yet the Mac mini deploy
 * ships it to production. Until 2026-09-29 both publishers pushed after only a subset of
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

  // Toolchain, Rust and packaging only. A data publish is not held on them:
  // the one Rust test that reads generated data (tests/ocr_corpus.rs, macOS
  // Vision OCR against overlay/public/data/augments.json) runs on the next
  // overlay change instead.
  const PACKAGING_ONLY = new Set([
    "Check build toolchain",
    "Run Rust tests (macOS)",
    "Type-check Rust tests (Windows)",
    "Build Windows installer",
    "Free Rust build space before macOS bundle",
    "Audit packaged artifacts",
    "Pack Microsoft Store package",
    "Build macOS app",
    "Check macOS app",
    // Pull requests only: the builds kept for trying before release.
    "Keep test builds",
    "Upload test builds",
  ]);
  // ci.yml's change detection only decides whether CI may skip the site build.
  // A data publish always changes public/data, so it never skips and has
  // nothing to detect.
  // Recording a green push for the deploy: publishers record their own data
  // commit after the push instead (scripts/push_data_commit.sh).
  // Runner disk housekeeping steps reclaim space on the persistent self-hosted
  // runner and are not site checks that data publishers must duplicate.
  const CI_ONLY = new Set([
    "Detect what changed",
    "Record green CI for the deploy",
    "Reclaim stale build space",
    "Clean build outputs after run",
  ]);
  // The overlay-builds workflow has the same runner housekeeping step.
  const HOUSEKEEPING_ONLY = new Set(["Reclaim stale build space"]);
  // Paused pipelines' tests (scripts/run_unit_tests.py): their own CI job,
  // which neither a publish nor a deploy waits on.
  const PAUSED_ONLY = new Set(["Install paused-pipeline Python dependencies", "Run paused-pipeline script tests", "Run model tests"]);
  const normalCi = [
    ...parseJobs(read("ci.yml"))
      .flat()
      .filter((step) => !CI_ONLY.has(step.name) && !PAUSED_ONLY.has(step.name)),
    // Runs for every push that touches data/internal/**.
    ...parseJobs(read("overlay-builds.yml"))
      .flat()
      .filter((step) => !PACKAGING_ONLY.has(step.name) && !HOUSEKEEPING_ONLY.has(step.name)),
  ];
  const required = [...new Set(normalCi.flatMap((step) => commands(step).map((c) => checkKey(step, c))))];

  // The repository's default GITHUB_TOKEN is read-only, so only a workflow
  // that asks for write access can push.
  const publishers = readdirSync(workflowsDir).filter(
    (file) => /\.ya?ml$/.test(file) && /contents:\s*write|write-all|\bgit push\b|push_data_commit\.sh/.test(read(file)),
  );
  // Publishers push through scripts/push_data_commit.sh, which retries a
  // rejected push on the moved branch head.
  const PUSH = /\bgit push\b|\bpush_data_commit\.sh\b/;

  test("finds the normal-CI checks and the publishers", () => {
    expect(required).toEqual(
      expect.arrayContaining([
        ".: npm run lint",
        "scripts: python3 run_unit_tests.py",
        "overlay: npm run audit:windows-artifact",
      ]),
    );
    expect(required).not.toContain("overlay/src-tauri: cargo test");
    expect(publishers).toEqual(expect.arrayContaining(["update-data.yml", "update-pbe-preview.yml"]));
  });

  test.each(publishers)("%s runs every normal-CI check before it pushes", (file) => {
    const pushes = (step: Step) => commands(step).some((c) => PUSH.test(c));
    const pushingJobs = parseJobs(read(file)).filter((steps) => steps.some(pushes));
    expect(pushingJobs).toHaveLength(1);
    const steps = pushingJobs[0];
    const pushAt = steps.findIndex(pushes);
    const push = steps[pushAt];

    expect(push.condition ?? "").not.toMatch(/always\(\)|failure\(\)|cancelled\(\)/);
    const script = readFileSync(path.join(process.cwd(), "scripts/push_data_commit.sh"), "utf-8");
    const pushCommands = [...commands(push), ...script.split("\n").map((l) => l.trim())].filter((c) => /\bgit push\b/.test(c));
    expect(pushCommands.length).toBeGreaterThan(0);
    for (const command of pushCommands) {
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

  // Both publishers share one concurrency group, so a run often waits while
  // main moves. Checking out the commit that queued it made the final push
  // fail non-fast-forward (Update Data, 2026-10-21 18:51Z).
  test.each(publishers)("%s checks out the branch head, not the commit that queued it", (file) => {
    const checkout = /^ {6}- uses: actions\/checkout@\S+\n {8}with:\n(?: {10}\S.*\n)*? {10}ref: \$\{\{ github\.ref \}\}$/m;
    expect(read(file)).toMatch(checkout);
  });
});


describe("data publication failures are not freshness-only issues", () => {
  const workflow = readFileSync(
    path.join(process.cwd(), ".github/workflows/update-data.yml"),
    "utf-8",
  );
  const notify = workflow.slice(workflow.indexOf("- name: Notify on failure"));
  const close = workflow.slice(
    workflow.indexOf("- name: Close publish failure issue after a successful data publish"),
    workflow.indexOf("- name: Notify on failure"),
  );

  test("freshness recovery cannot close a failed publication issue", () => {
    expect(notify).toContain("--label data-publish-failure");
    expect(notify).not.toContain("--label data-staleness");
    expect(notify).not.toContain("steps.freshness.outputs.issue");
  });

  test("a publish failure is closed only after a later real data publish succeeds", () => {
    expect(close).toContain("if: success() && steps.stage.outputs.publish == 'true'");
    expect(close).toContain("--label data-publish-failure");
    expect(close).toContain("gh issue close");
  });
});
