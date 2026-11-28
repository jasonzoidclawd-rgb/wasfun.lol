import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Every job runs on the self-hosted Mac mini, and `main` has no branch
 * protection (outside audit, 2026-11-18). A workflow without a permissions
 * block gets the repository's default token, which can be write-all, so a pull
 * request's code could push to main with the job's own token. Each workflow
 * names the scopes it uses.
 */
const dir = path.join(process.cwd(), ".github/workflows");
const workflows = readdirSync(dir)
  .filter((name) => name.endsWith(".yml"))
  .map((name) => ({ name, text: readFileSync(path.join(dir, name), "utf-8") }));

const topLevel = (text: string) => /^permissions:\n((?: {2}.+\n)+)/m.exec(text)?.[1] ?? null;

describe("workflow token permissions", () => {
  test.each(workflows)("$name declares its token scopes", ({ text }) => {
    const jobs = text.slice(text.indexOf("\njobs:\n"));
    const jobCount = (jobs.match(/^ {2}[\w-]+:\n/gm) ?? []).length;
    const jobScoped = (jobs.match(/^ {4}permissions:/gm) ?? []).length;
    expect(topLevel(text) !== null || jobScoped === jobCount).toBe(true);
  });

  test("workflows that run pull request code can only read the repository", () => {
    const prWorkflows = workflows.filter(({ text }) => /^ {2}pull_request(_target)?:/m.test(text));
    expect(prWorkflows.map((w) => w.name).sort()).toEqual(["android-cleanup.yml", "ci.yml", "overlay-builds.yml"]);
    for (const { name, text } of prWorkflows) {
      expect(topLevel(text), name).toMatch(/contents: read/);
      expect(text, name).not.toMatch(/: write\b/);
      expect(text, name).not.toMatch(/pull_request_target/);
    }
  });
});
