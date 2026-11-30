import { beforeEach, describe, expect, test } from "vitest";
import { resetRateLimits } from "../api/rate-limit";
import {
  DAILY_CAP,
  FEEDBACK_LIMIT,
  IMAGE_MAX_BYTES,
  MAX_IMAGES,
  handleFeedback,
  issueBody,
  sniffImage,
  type FeedbackDeps,
  type FeedbackReport,
  type StoredReport,
} from "../feedback/report";
import { readContext } from "../feedback/context";
import { REPORT_ID_PATTERN, reportStatusPath } from "../feedback/limits";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);

function fakeDeps(overrides: Partial<FeedbackDeps> = {}) {
  const calls = {
    images: [] as string[],
    issues: [] as StoredReport[],
    statuses: [] as { id: string; locale: string | null }[],
    contacts: [] as { id: string; email: string }[],
  };
  const deps: FeedbackDeps = {
    enabled: () => true,
    countToday: async () => 0,
    putImage: async (path) => {
      calls.images.push(path);
      return path;
    },
    saveReport: async (report) => {
      calls.issues.push(report);
    },
    saveStatus: async (status) => {
      calls.statuses.push(status);
    },
    saveContact: async (contact) => {
      calls.contacts.push(contact);
    },
    emailEnabled: () => false,
    publicEnabled: () => false,
    patches: async () => ({ game: "26.23", statistics: "26.22" }),
    now: () => Date.parse("2026-10-28T12:00:00Z"),
    ...overrides,
  };
  return { deps, calls };
}

function post(fields: Record<string, string>, images: Uint8Array[] = [], address = "203.0.113.7"): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  images.forEach((bytes, i) => form.append("images", new Blob([bytes as BlobPart]), `shot-${i}.png`));
  return new Request("https://wasfun.lol/api/feedback", { method: "POST", body: form, headers: { "x-forwarded-for": address } });
}

const valid = { kind: "bug", message: "The augment page shows no win rates for Ahri.", locale: "zh-TW", page: "/zh-TW/augments" };

beforeEach(() => resetRateLimits());

describe("handleFeedback", () => {
  test("stores one report with the screenshots stored first", async () => {
    const { deps, calls } = fakeDeps();
    const response = await handleFeedback(post(valid, [PNG, JPEG]), deps);
    expect(response.status).toBe(200);
    expect(calls.images).toHaveLength(2);
    expect(calls.images[0]).toMatch(/^2026-10-28\/2026-10-28-[0-9a-f]{8}-1\.png$/);
    expect(calls.images[1]).toMatch(/-2\.jpg$/);
    expect(calls.issues).toHaveLength(1);
    const stored = calls.issues[0];
    expect(stored.image_paths).toEqual(calls.images);
    expect(stored.source).toBe("web");
    expect(stored.title).toBe("[Visitor Bug] The augment page shows no win rates for Ahri.");
    expect(stored.labels).toEqual(["visitor-report", "bug"]);
    expect(stored.body).toContain("- Page: https://wasfun.lol/zh-TW/augments");
    expect(stored.body).toContain("- Language: zh-TW");
    expect(stored.body).toContain("- Game patch on the site: 26.23 · statistics patch: 26.22");
  });

  test("a wrong-data report carries the page, language and patch, and says to check Riot's data", async () => {
    const { deps, calls } = fakeDeps();
    const fields = { kind: "data", message: "Weapon of Destiny says 30% but the tooltip says 25%.", locale: "ko", page: "/ko/augments/weapon-of-destiny" };
    expect((await handleFeedback(post(fields), deps)).status).toBe(200);
    const stored = calls.issues[0];
    expect(stored.kind).toBe("data");
    expect(stored.labels).toEqual(["visitor-report", "data"]);
    expect(stored.title).toBe("[Visitor Wrong data] Weapon of Destiny says 30% but the tooltip says 25%.");
    expect(stored.body).toContain("- Page: https://wasfun.lol/ko/augments/weapon-of-destiny");
    expect(stored.body).toContain("- Language: ko");
    expect(stored.body).toContain("26.23");
    expect(stored.body).toContain("CommunityDragon");
  });

  test("an overlay report names the overlay and its version, and drops a version that is not one", async () => {
    const { deps, calls } = fakeDeps();
    await handleFeedback(post({ ...valid, page: "", source: "overlay", version: "0.3.12" }), deps);
    expect(calls.issues[0].labels).toEqual(["visitor-report", "bug", "overlay"]);
    expect(calls.issues[0].title.startsWith("[Overlay Bug]")).toBe(true);
    expect(calls.issues[0].body).toContain("- From: overlay 0.3.12");
    await handleFeedback(post({ ...valid, source: "overlay", version: "<script>" }, [], "203.0.113.8"), deps);
    expect(calls.issues[1].body).toContain("- From: overlay (version unknown)");
    await handleFeedback(post({ ...valid, source: "admin", version: "0.3.12" }, [], "203.0.113.9"), deps);
    expect(calls.issues[2].source).toBe("web");
    expect(calls.issues[2].body).toContain("- From: website");
  });

  test("still stores the report when the patch cannot be read", async () => {
    const { deps, calls } = fakeDeps({ patches: async () => Promise.reject(new Error("no file")) });
    expect((await handleFeedback(post(valid), deps)).status).toBe(200);
    expect(calls.issues[0].body).toContain("- Game patch on the site: unknown · statistics patch: unknown");
  });

  test("is off, and stores nothing, when the server cannot store reports", async () => {
    const { deps, calls } = fakeDeps({ enabled: () => false });
    expect((await handleFeedback(post(valid), deps)).status).toBe(503);
    expect(calls.issues).toHaveLength(0);
  });

  test("refuses a short message, an unknown kind, too many images and a non-image", async () => {
    const { deps, calls } = fakeDeps();
    expect((await handleFeedback(post({ ...valid, message: "broken" }, [], "1.1.1.1"), deps)).status).toBe(400);
    expect((await handleFeedback(post({ ...valid, kind: "spam" }, [], "1.1.1.2"), deps)).status).toBe(400);
    const many = Array.from({ length: MAX_IMAGES + 1 }, () => PNG);
    expect((await handleFeedback(post(valid, many, "1.1.1.3"), deps)).status).toBe(400);
    expect((await handleFeedback(post(valid, [new TextEncoder().encode("<svg onload=alert(1)>")], "1.1.1.4"), deps)).status).toBe(400);
    const big = new Uint8Array(IMAGE_MAX_BYTES + 1);
    big.set(PNG);
    expect((await handleFeedback(post(valid, [big], "1.1.1.5"), deps)).status).toBe(413);
    expect(calls.issues).toHaveLength(0);
  });

  test("counts the bytes of a chunked upload that declares no length (413)", async () => {
    const { deps, calls } = fakeDeps();
    const boundary = "----cap";
    const head = new TextEncoder().encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="message"\r\n\r\n${"x".repeat(100)}\r\n--${boundary}\r\nContent-Disposition: form-data; name="images"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`,
    );
    const pad = new Uint8Array(1_000_000);
    const request = new Request("https://wasfun.lol/api/feedback", {
      method: "POST",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}`, "x-forwarded-for": "9.9.9.9" },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(head);
          for (let i = 0; i < 5; i += 1) controller.enqueue(pad);
          controller.close();
        },
      }),
      // @ts-expect-error duplex is required by Node for streamed request bodies
      duplex: "half",
    });
    expect(request.headers.get("content-length")).toBeNull();
    expect((await handleFeedback(request, deps)).status).toBe(413);
    expect(calls.issues).toHaveLength(0);
  });

  test("answers a bot that filled the hidden field as a success and files nothing", async () => {
    const { deps, calls } = fakeDeps();
    const response = await handleFeedback(post({ ...valid, website: "http://spam.example" }), deps);
    expect(response.status).toBe(200);
    expect(calls.issues).toHaveLength(0);
  });

  test("limits each address and stops at the daily cap", async () => {
    const { deps } = fakeDeps();
    for (let i = 0; i < FEEDBACK_LIMIT.limit; i += 1) expect((await handleFeedback(post(valid), deps)).status).toBe(200);
    expect((await handleFeedback(post(valid), deps)).status).toBe(429);

    const capped = fakeDeps({ countToday: async () => DAILY_CAP });
    expect((await handleFeedback(post(valid, [], "198.51.100.1"), capped.deps)).status).toBe(429);
    expect(capped.calls.issues).toHaveLength(0);
  });

  test("says the report did not go through when the store fails", async () => {
    const { deps } = fakeDeps({
      saveReport: async () => {
        throw new Error("Supabase answered 500");
      },
    });
    expect((await handleFeedback(post(valid), deps)).status).toBe(502);
  });

  test("drops a page or language that is not a plain site path or language code", async () => {
    const { deps, calls } = fakeDeps();
    await handleFeedback(post({ ...valid, page: "https://evil.example/x", locale: "<b>" }), deps);
    expect(calls.issues[0].body).toContain("- Page: unknown");
    expect(calls.issues[0].body).toContain("- Language: unknown");
  });
});

describe("reply channels (status page, email, public issue)", () => {
  test("answers with the report's id and keeps a status row for its page", async () => {
    const { deps, calls } = fakeDeps();
    const response = await handleFeedback(post(valid), deps);
    const answer = (await response.json()) as { id: string };
    expect(answer.id).toMatch(REPORT_ID_PATTERN);
    expect(calls.statuses).toEqual([{ id: answer.id, locale: "zh-TW" }]);
    expect(calls.issues[0].id).toBe(answer.id);
    expect(reportStatusPath(answer.id)).toBe(`/feedback/r/${answer.id}`);
  });

  test("while the form offers neither, an email or a public tick is ignored and the row has no public fields", async () => {
    const { deps, calls } = fakeDeps();
    await handleFeedback(post({ ...valid, email: "a@example.com", public: "on" }), deps);
    expect(calls.contacts).toEqual([]);
    expect(calls.issues[0]).not.toHaveProperty("public");
    expect(calls.issues[0]).not.toHaveProperty("public_body");
    expect(calls.issues[0].body).toContain("Posted publicly: no · email for replies: none");
  });

  test("keeps a valid email apart from the report, refuses a malformed one, and never writes it into the issue", async () => {
    const { deps, calls } = fakeDeps({ emailEnabled: () => true });
    const response = await handleFeedback(post({ ...valid, email: " player@example.com " }), deps);
    const { id } = (await response.json()) as { id: string };
    expect(calls.contacts).toEqual([{ id, email: "player@example.com" }]);
    expect(calls.issues[0].body).not.toContain("player@example.com");
    expect(calls.issues[0].body).toContain("email for replies: given");

    resetRateLimits();
    const bad = fakeDeps({ emailEnabled: () => true });
    const refused = await handleFeedback(post({ ...valid, email: "not an address" }), bad.deps);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "bad-email" });
    expect(bad.calls.issues).toEqual([]);
  });

  test("a report to post publicly carries a public text without the browser, screenshots, email or id", async () => {
    const { deps, calls } = fakeDeps({ emailEnabled: () => true, publicEnabled: () => true });
    const request = new Request("https://wasfun.lol/api/feedback", {
      method: "POST",
      body: (() => {
        const form = new FormData();
        for (const [key, value] of Object.entries({ ...valid, email: "p@example.com", public: "on" })) form.set(key, value);
        form.append("images", new Blob([PNG as BlobPart]), "shot.png");
        return form;
      })(),
      headers: { "x-forwarded-for": "203.0.113.9", "user-agent": "SecretBrowser/1.0" },
    });
    const { id } = (await (await handleFeedback(request, deps)).json()) as { id: string };
    const stored = calls.issues[0];
    expect(stored.public).toBe(true);
    expect(stored.public_body).toContain("The augment page shows no win rates for Ahri.");
    expect(stored.public_body).toContain("- Page: https://wasfun.lol/zh-TW/augments");
    for (const secret of ["SecretBrowser", "p@example.com", id, "screenshot", "supabase"]) expect(stored.public_body).not.toContain(secret);
    expect(stored.body).toContain("Posted publicly: yes");
  });

  test("an unticked box keeps the report private", async () => {
    const { deps, calls } = fakeDeps({ publicEnabled: () => true });
    await handleFeedback(post(valid), deps);
    expect(calls.issues[0]).not.toHaveProperty("public");
  });

  test("a status row or contact that cannot be stored does not fail the report", async () => {
    const { deps, calls } = fakeDeps({
      emailEnabled: () => true,
      saveStatus: async () => {
        throw new Error("no table");
      },
      saveContact: async () => {
        throw new Error("no table");
      },
    });
    const response = await handleFeedback(post({ ...valid, email: "a@example.com" }), deps);
    expect(response.status).toBe(200);
    expect(calls.issues).toHaveLength(1);
  });
});

describe("issueBody", () => {
  const report: FeedbackReport = {
    id: "2026-10-28-abcd1234",
    kind: "idea",
    message: "Ping @jasonzoidclawd-rgb ``` </details> ![x](https://evil.example/t.png)",
    page: null,
    locale: "en",
    source: "web",
    appVersion: null,
    userAgent: "Mozilla/5.0",
    images: [],
    email: null,
    public: false,
  };

  test("quotes the visitor's text in a fence it cannot close", () => {
    const body = issueBody(report, { game: null, statistics: null });
    const fence = body.match(/^(`{4,})text$/m)?.[1];
    expect(fence).toBeDefined();
    expect(fence!.length).toBeGreaterThan(3);
    const start = body.indexOf(`${fence}text\n`) + fence!.length + 5;
    expect(body.slice(start, body.indexOf(`\n${fence}`, start))).toBe(report.message);
  });
});

describe("sniffImage", () => {
  test("reads the type from the bytes", () => {
    expect(sniffImage(PNG)).toBe("png");
    expect(sniffImage(JPEG)).toBe("jpeg");
    expect(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
    expect(sniffImage(new TextEncoder().encode("GIF89a"))).toBeNull();
  });
});

describe("readContext", () => {
  test("takes the kind and page from the link that opened the form", () => {
    const read = readContext("https://wasfun.lol/zh-TW/feedback?kind=data&from=%2Fzh-TW%2Faugments%2Fweapon-of-destiny", "");
    expect(read.kind).toBe("data");
    expect(read.context).toEqual({ page: "/zh-TW/augments/weapon-of-destiny", source: "web", version: null });
  });

  test("falls back to a same-site referrer and ignores another site's", () => {
    expect(readContext("https://wasfun.lol/feedback", "https://wasfun.lol/champions/ahri").context.page).toBe("/champions/ahri");
    expect(readContext("https://wasfun.lol/feedback", "https://evil.example/x").context.page).toBeNull();
    expect(readContext("https://wasfun.lol/feedback?from=https://evil.example", "").context.page).toBeNull();
    expect(readContext("https://wasfun.lol/feedback?kind=spam", "").kind).toBeNull();
  });

  test("an overlay link carries its version and no page", () => {
    const read = readContext("https://wasfun.lol/ja/feedback?source=overlay&version=0.3.12", "");
    expect(read.context).toEqual({ page: null, source: "overlay", version: "0.3.12" });
  });
});
