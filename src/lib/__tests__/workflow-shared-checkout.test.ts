import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

// Every workflow runs on the Mini's self-hosted runners, which keep one work
// folder per repository for all workflows. A sparse checkout there persists:
// on 2026-11-27 Feedback to Issues checked out one file sparsely and every
// later CI job on that runner found the tree reduced to that file.
describe("workflows never narrow the runners' shared checkout", () => {
  const dir = path.join(process.cwd(), ".github/workflows");
  const files = readdirSync(dir).filter((file) => /\.ya?ml$/.test(file));

  test.each(files)("%s uses no sparse checkout", (file) => {
    expect(readFileSync(path.join(dir, file), "utf-8")).not.toMatch(/^\s*sparse-checkout(-cone-mode)?\s*:/m);
  });
});
