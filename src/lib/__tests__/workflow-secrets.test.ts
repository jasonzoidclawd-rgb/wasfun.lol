import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Every job runs on the same self-hosted Mini as user `ci`, pull-request jobs
 * included. A secret written to a fixed path such as /tmp/gcp-sa.json outlives
 * its job and is readable by every later one.
 */
describe("workflows never leave a secret on the runner's disk", () => {
  const dir = path.join(process.cwd(), ".github/workflows");
  const workflows = readdirSync(dir)
    .filter((f) => f.endsWith(".yml"))
    .map((f) => ({ file: f, text: readFileSync(path.join(dir, f), "utf-8") }));
  const secretWrite = /(printf|echo)[^|\n]*\$\{?[A-Z_]*(KEY|SECRET|TOKEN|JSON|PASSWORD)[A-Z_]*\}?[^|\n]*>\s*("?)([^\s"]+)\3/g;

  test("a secret written to a file goes to a mktemp path removed on exit", () => {
    const writes = workflows.flatMap(({ file, text }) =>
      [...text.matchAll(secretWrite)].map((m) => ({ file, target: m[4], text })),
    );
    expect(writes.length).toBeGreaterThan(0); // the BigQuery key file
    for (const { file, target, text } of writes) {
      expect(target, `${file}: ${target}`).not.toMatch(/^\/(tmp|var|Users)\//);
      const variable = target.replace(/^\$\{?/, "").replace(/\}?$/, "");
      expect(text, `${file}: ${target} comes from mktemp`).toMatch(new RegExp(`${variable}="\\$\\(mktemp`));
      expect(text, `${file}: ${target} is removed on exit`).toMatch(new RegExp(`trap 'rm -f "\\$${variable}"' EXIT`));
    }
  });
});
