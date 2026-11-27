import { describe, expect, test } from "vitest";
import { fileReports, withScreenshots } from "../../../scripts/feedback_to_issues.mjs";

type Row = { id: string; title: string; body: string; labels: string[]; image_paths: string[] };

function fakeClients(rows: Row[], fail: { issue?: boolean; markFiled?: boolean; image?: boolean } = {}) {
  const calls = { released: [] as string[], filed: [] as [string, number][], issues: [] as { body: string }[], signed: [] as string[] };
  const clients = {
    claimNew: async () => rows,
    release: async (id: string) => void calls.released.push(id),
    markFiled: async (id: string, number: number) => {
      if (fail.markFiled) throw new Error("Supabase 500");
      calls.filed.push([id, number]);
    },
    stuck: async () => [],
    pruneFiled: async () => {},
    signImage: async (path: string) => {
      if (fail.image) throw new Error("Supabase 404");
      calls.signed.push(path);
      return `https://x.supabase.co/storage/v1/object/sign/feedback-screenshots/${path}?token=t`;
    },
    createIssue: async (issue: { body: string }) => {
      if (fail.issue) throw new Error("GitHub 500");
      calls.issues.push(issue);
      return 7;
    },
  };
  return { clients, calls };
}

const row: Row = { id: "2026-11-27-abcd1234", title: "[Visitor Bug] x", body: "Report body", labels: ["visitor-report", "bug"], image_paths: ["2026-11-27/2026-11-27-abcd1234-1.png"] };
const quiet = () => {};

describe("fileReports", () => {
  test("opens the issue with links to the screenshots and marks the row filed", async () => {
    const { clients, calls } = fakeClients([row]);
    const result = await fileReports(clients, Date.now(), quiet);
    expect(result.filed).toEqual([{ id: row.id, issue: 7 }]);
    expect(calls.signed).toEqual(row.image_paths);
    expect(calls.issues[0].body).toContain("![screenshot 1](https://x.supabase.co/storage/v1/object/sign/feedback-screenshots/2026-11-27/");
    expect(calls.issues[0].body).toContain("links work for 14 days");
    expect(calls.filed).toEqual([[row.id, 7]]);
    expect(calls.released).toEqual([]);
  });

  test("a report whose issue could not be opened goes back to the queue", async () => {
    for (const fail of [{ issue: true }, { image: true }]) {
      const { clients, calls } = fakeClients([row], fail);
      const result = await fileReports(clients, Date.now(), quiet);
      expect(result.failed).toHaveLength(1);
      expect(calls.released).toEqual([row.id]);
      expect(calls.issues).toHaveLength(0);
    }
  });

  test("a report whose issue exists is never queued again, even if marking it fails", async () => {
    const { clients, calls } = fakeClients([row], { markFiled: true });
    const result = await fileReports(clients, Date.now(), quiet);
    expect(result.failed).toHaveLength(1);
    expect(calls.issues).toHaveLength(1);
    expect(calls.released).toEqual([]);
  });
});

describe("withScreenshots", () => {
  test("leaves a body without screenshots alone", () => {
    expect(withScreenshots("body", [])).toBe("body");
  });
});
