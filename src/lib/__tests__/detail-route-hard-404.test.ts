import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Regression: /augments/<unknown>, /items/<unknown>, /patch-notes/<unknown>
 * and /tier-list/<unknown> answered HTTP 200 with the not-found body (a soft
 * 404), and the CDN cached it. Each section's `loading.tsx` wrapped its
 * detail page in Suspense, so the shell flushed a 200 before `notFound()` ran.
 * The list pages keep their skeletons inside a `(list)` route group, which is
 * not on the detail route's path (the champions fix, 4954c336).
 *
 * Rule: a loading file may only wrap pages whose path has no dynamic segment
 * other than `[locale]`.
 */

const APP = path.join(process.cwd(), "src/app");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const files = walk(APP);
const loadingDirs = files
  .filter((file) => path.basename(file).startsWith("loading."))
  .map((file) => path.dirname(file));

const isDynamicSegment = (segment: string) => /^\[.+\]$/.test(segment) && segment !== "[locale]";

describe("no streaming boundary wraps a dynamic route", () => {
  test("the list sections keep their skeletons", () => {
    const relative = loadingDirs.map((dir) => path.relative(APP, dir));
    for (const section of ["augments", "champions", "items", "patch-notes", "tier-list"]) {
      expect(relative).toContain(`[locale]/${section}/(list)`);
    }
  });

  test.each(loadingDirs.map((dir) => [path.relative(APP, dir), dir]))(
    "%s/loading wraps no page with a dynamic segment",
    (_name, dir) => {
      const wrapped = files
        .filter((file) => file.startsWith(dir + path.sep) && path.basename(file).startsWith("page."))
        .map((file) => path.relative(APP, file))
        .filter((file) => file.split(path.sep).some(isDynamicSegment));

      expect(wrapped).toEqual([]);
    },
  );
});
