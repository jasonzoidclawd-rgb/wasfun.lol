import { beforeEach, describe, expect, test, vi } from "vitest";

// Patch day: the game text of every page moved to a new patch (structural clock)
// while the statistics provider had not published yet (statistics clock). On
// 2026-11-18 the 26.23 text went live and all 4,186 augment URLs still carried
// the 2026-11-15 statistics date, so IndexNow had nothing to send.
const STATISTICS_AT = "2026-11-15T13:27:35.356Z";
const STRUCTURAL_AT = "2026-11-18T11:14:41.917Z";

const files = vi.hoisted(() => ({ status: "" as string }));

vi.mock("fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("fs/promises")>();
  const readFile = (async (file: unknown, ...rest: unknown[]) => {
    const name = String(file);
    if (name.endsWith("meta.json")) return JSON.stringify({ patch: "26.22", scraped_at: STATISTICS_AT });
    if (name.endsWith("pipeline-status.json")) return files.status;
    return (actual.readFile as (...args: unknown[]) => Promise<unknown>)(file, ...rest);
  }) as typeof actual.readFile;
  return { ...actual, readFile, default: { ...actual, readFile } };
});

async function augmentLastmods(): Promise<Set<string>> {
  const { sitemapSections } = await import("@/lib/sitemap/entries");
  const { augments } = await sitemapSections();
  expect(augments.length).toBeGreaterThan(0);
  return new Set(augments.map((entry) => new Date(entry.lastModified as Date).toISOString()));
}

describe("sitemap: data pages follow the later of the two clocks", () => {
  beforeEach(() => vi.resetModules());

  test("a new structural patch re-dates the pages even when statistics did not move", async () => {
    files.status = JSON.stringify({ structural: { patch: "26.23", published_at: STRUCTURAL_AT } });
    expect([...(await augmentLastmods())]).toEqual([STRUCTURAL_AT]);
  });

  test("a statistics refresh after the patch publish dates them by the statistics clock", async () => {
    files.status = JSON.stringify({ structural: { patch: "26.22", published_at: "2026-11-04T00:00:00.000Z" } });
    expect([...(await augmentLastmods())]).toEqual([STATISTICS_AT]);
  });

  test("without a structural date the statistics clock is used, as before", async () => {
    files.status = JSON.stringify({ structural: { patch: "26.23" } });
    expect([...(await augmentLastmods())]).toEqual([STATISTICS_AT]);
  });
});
