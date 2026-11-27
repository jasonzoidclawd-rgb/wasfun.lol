import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// The project lead's branches (claude/lead-*) hold model-written code that a
// pull-request job runs. As user `ci` it could leave something behind for a
// later job that holds the release or data secrets, so every job a pull request
// starts either sends those branches to the `cipr` runner (label wasfun-ci-pr,
// scripts/setup-mac-runner.sh RUNNER_POOL=pr) or skips them. The branch name
// is a safe key because only Jason's account pushes claude/lead-* branches
// (project-lead.sh, after its checks) and those branches cannot change
// .github/ (PROTECTED in scripts/project_lead.py).
const LEAD_RUNS_ON =
  "${{ startsWith(github.head_ref, 'claude/lead-') && fromJSON('[\"self-hosted\",\"macOS\",\"wasfun-ci-pr\"]') || fromJSON('[\"self-hosted\",\"macOS\",\"wasfun-ci\"]') }}";
// head_ref on a pull request, ref_name on a manual run of a lead branch
const SKIPS_LEAD = "if: ${{ !startsWith(github.head_ref || github.ref_name, 'claude/lead-') }}";
const PUSH_ONLY = /^\s*if: github\.event_name == 'push'/m;

function jobs(text: string): { name: string; body: string }[] {
  const start = text.search(/^jobs:\s*$/m);
  const lines = text.slice(start).split("\n").slice(1);
  const out: { name: string; body: string }[] = [];
  for (const line of lines) {
    const m = /^ {2}([\w-]+):\s*$/.exec(line);
    if (m) out.push({ name: m[1], body: "" });
    else if (out.length) out[out.length - 1].body += `${line}\n`;
  }
  return out;
}

describe("the project lead's pull requests never run as ci", () => {
  const dir = path.join(process.cwd(), ".github/workflows");
  const workflows = readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((file) => ({ file, text: readFileSync(path.join(dir, file), "utf-8") }));
  const onPullRequest = workflows.filter(({ text }) => /^\s{2}pull_request(_target)?:/m.test(text));
  const rows = onPullRequest.flatMap(({ file, text }) => jobs(text).map((j) => ({ file, ...j })));

  test("the pull-request workflows are the ones this test knows", () => {
    expect(onPullRequest.map((w) => w.file).sort()).toEqual(["android-app.yml", "ci.yml", "overlay-builds.yml"]);
  });

  test.each(rows.map((r) => [`${r.file} ${r.name}`, r] as const))("%s routes or skips lead branches", (_, r) => {
    const routed = r.body.includes(`runs-on: ${LEAD_RUNS_ON}`);
    const skipped = r.body.includes(SKIPS_LEAD) || PUSH_ONLY.test(r.body);
    expect(routed || skipped, `${r.file} ${r.name}`).toBe(true);
  });

  test("no job that can run on the lead's runner uses a secret", () => {
    for (const r of rows.filter((x) => x.body.includes("wasfun-ci-pr"))) {
      expect(r.body, `${r.file} ${r.name}`).not.toMatch(/secrets\./);
    }
  });
});
