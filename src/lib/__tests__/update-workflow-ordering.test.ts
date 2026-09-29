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
  type Step = {
    name: string;
    condition?: string;
    uses?: string;
    workingDirectory: string;
    continueOnError: boolean;
    run: string[];
  };

  const workflowsDir = path.join(process.cwd(), ".github/workflows");
  const read = (file: string) => readFileSync(path.join(workflowsDir, file), "utf-8");

  // Just enough YAML for these workflows: job ids at 2 spaces, steps at 6,
  // step keys at 8. A value continues on deeper lines: a `|` block keeps its
  // line breaks, any other value (`>`, plain) folds them into spaces.
  function parseJobs(source: string): Step[][] {
    const jobs: Step[][] = [];
    let steps: Step[] | undefined;
    let value: { step: Step; key: string; literal: boolean; lines: string[] } | undefined;
    const endValue = () => {
      if (!value) return;
      const { step, key, literal, lines } = value;
      const text = (literal ? lines.join("\n") : lines.join("\n").replace(/(?<=.)\n(?=.)/g, " ")).trim();
      if (key === "name") step.name = text;
      if (key === "if") step.condition = text;
      if (key === "uses") step.uses = text;
      if (key === "working-directory") step.workingDirectory = text;
      if (key === "continue-on-error") step.continueOnError = text !== "false";
      if (key === "run") step.run = text.split("\n");
      value = undefined;
    };
    for (const raw of source.slice(source.search(/^jobs:/m)).split("\n")) {
      if (value && (raw.trim() === "" || raw.startsWith(" ".repeat(9)))) {
        value.lines.push(raw.trim());
        continue;
      }
      endValue();
      if (/^ {2}[\w-]+:\s*$/.test(raw)) jobs.push((steps = []));
      let line = raw;
      if (steps && line.startsWith("      - ")) {
        steps.push({ name: "", workingDirectory: ".", continueOnError: false, run: [] });
        line = " ".repeat(8) + line.slice(8);
      }
      const key = /^ {8}([\w-]+):\s*(.*?)\s*$/.exec(line);
      const step = steps?.at(-1);
      if (!key || !step) continue;
      const [, name, first] = key;
      value = { step, key: name, literal: first.startsWith("|"), lines: /^[|>]/.test(first) ? [] : [first] };
    }
    endValue();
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
  // Setting up and uploading check nothing; any other action is a check.
  const NOT_CHECKS = new Set(["actions/checkout", "actions/setup-node", "actions/setup-python", "actions/upload-artifact"]);
  function checks(step: Step): string[] {
    if (step.uses === undefined) return commands(step).map((command) => checkKey(step, command));
    return NOT_CHECKS.has(step.uses.split("@")[0]) ? [] : [`uses: ${step.uses}`];
  }

  // Windows toolchain and packaging only. None of it reads generated data:
  // the one Rust test that does (tests/ocr_corpus.rs) is macOS-only.
  const WINDOWS_ONLY = new Set([
    "Set up Rust",
    "Install NSIS",
    "Run Rust tests",
    "Build Windows installer",
    "Audit packaged artifacts",
  ]);
  function requiredChecks(ci: string, windowsOverlay: string): string[] {
    const steps = [
      ...parseJobs(ci).flat(),
      // Runs for every push that touches data/internal/**.
      ...parseJobs(windowsOverlay)
        .flat()
        .filter((step) => !WINDOWS_ONLY.has(step.name)),
    ];
    return [...new Set(steps.flatMap(checks))];
  }
  const required = requiredChecks(read("ci.yml"), read("windows-overlay.yml"));

  // `git push`, also after git's own options (`git -c key=value push`).
  const GIT_PUSH = /\bgit([ \t]+-\S+([ \t]+[^\s-]\S*)?)*[ \t]+push\b/;
  // The repository's default GITHUB_TOKEN is read-only, so only a workflow
  // that asks for write access, or pushes with another token, can push.
  const canPush = (source: string) => /contents:\s*['"]?write|write-all/.test(source) || GIT_PUSH.test(source);
  const publishers = readdirSync(workflowsDir).filter((file) => /\.ya?ml$/.test(file) && canPush(read(file)));

  // Every way `source` could push without having passed all of `required`.
  function violations(source: string, required: string[]): string[] {
    const pushes = (step: Step) => commands(step).some((command) => GIT_PUSH.test(command));
    const pushingJobs = parseJobs(source).filter((steps) => steps.some(pushes));
    if (pushingJobs.length !== 1) return [`${pushingJobs.length} jobs run git push, not 1`];
    const [steps] = pushingJobs;
    // `defaults:` and `shell:` can run a check elsewhere, or in a shell that
    // does not stop at a failed command.
    const found = /^\s*(defaults|shell):/m.test(source) ? ["sets a default or a shell"] : [];
    steps.forEach((push, pushAt) => {
      if (!pushes(push)) return;
      if (/always\(\)|failure\(\)|cancelled\(\)/.test(push.condition ?? "")) {
        found.push(`${push.name} can run after a failure`);
      }
      // A plain fast-forward push: an option or refspec prefix could force,
      // delete or mirror what production serves.
      for (const command of commands(push).filter((c) => GIT_PUSH.test(c))) {
        if (!/^git push( origin( [\w.][\w./-]*(:[\w./-]+)?)?)?$/.test(command)) found.push(`${push.name}: ${command}`);
      }
      // A check counts only if it runs whenever the push does and its failure
      // fails the job.
      const enforced = steps
        .slice(0, pushAt)
        .filter((step) => !step.continueOnError && [undefined, push.condition].includes(step.condition))
        .filter((step) => !commands(step).some((c) => /^set \+e\b/.test(c)))
        .flatMap(checks);
      found.push(...required.filter((check) => !enforced.includes(check)).map((check) => `${push.name} skips ${check}`));
    });
    return found;
  }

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
    expect(violations(read(file), required)).toEqual([]);
  });

  // Each edit below got past this guard until the post-merge review of #84.
  describe("catches", () => {
    const REQUIRED = [".: npm test", ".: npm run lint"];
    const PUSH = ["      - name: Push", "        run: |", "          git commit -am data", "          git push", ""].join("\n");
    const PUBLISHER = [
      "jobs:",
      "  publish:",
      "    permissions:",
      "      contents: write",
      "    steps:",
      "      - uses: actions/checkout@v4",
      "      - name: Run tests",
      "        run: npm test",
      "      - name: Run lint",
      "        run: npm run lint",
      PUSH,
    ].join("\n");

    test("nothing in a publisher that runs both checks first", () => {
      expect(canPush(PUBLISHER)).toBe(true);
      expect(violations(PUBLISHER, REQUIRED)).toEqual([]);
    });

    test.each([
      ["a multi-line if:", "      - name: Push\n", "      - name: Push\n        if: >-\n          always()\n"],
      ["an if: continued on the next line", "      - name: Push\n", "      - name: Push\n        if: github.ref == 'refs/heads/main'\n          || always()\n"],
      ["a second push step", PUSH, `${PUSH}      - name: Retry\n        if: failure()\n        run: git push\n`],
      ["a folded run:", "        run: npm run lint\n", "        run: >\n          npm run lint\n          || true\n"],
      ["a default shell", "    steps:\n", "    defaults:\n      run:\n        shell: bash {0}\n    steps:\n"],
      ["a default working directory", "    steps:\n", "    defaults:\n      run:\n        working-directory: overlay\n    steps:\n"],
      ["combined push flags", "          git push\n", "          git push -fu origin HEAD\n"],
      ["a mirror push", "          git push\n", "          git push --mirror\n"],
    ])("%s", (_, find, replace) => {
      expect(PUBLISHER).toContain(find);
      expect(violations(PUBLISHER.replace(find, replace), REQUIRED)).not.toEqual([]);
    });

    test("a quoted write permission", () => {
      const source = PUBLISHER.replace("contents: write", "contents: 'write'").replace(
        PUSH,
        "      - uses: stefanzweifel/git-auto-commit-action@v5\n",
      );
      expect(canPush(source)).toBe(true);
      expect(violations(source, REQUIRED)).not.toEqual([]);
    });

    test("git options before push, without write access", () => {
      const source = PUBLISHER.replace("contents: write", "contents: read").replace("git push", "git -c protocol.version=2 push");
      expect(canPush(source)).toBe(true);
      expect(violations(source, REQUIRED)).not.toEqual([]);
    });

    test("an action run as a check in normal CI", () => {
      const ci = ["jobs:", "  test:", "    steps:", "      - uses: actions/checkout@v5.0.1", "      - uses: example/data-contract-check@v1", ""];
      expect(requiredChecks(ci.join("\n"), "")).toEqual(["uses: example/data-contract-check@v1"]);
    });
  });
});
