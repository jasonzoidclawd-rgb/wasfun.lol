import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { downloadPinned, fetchLatestOverlayRelease, parseLatestRelease } from "@/lib/overlay/latest-release";

// The shape release-overlay.yml publishes (overlay-v0.3.3, read 2026-11-04).
const MANIFEST = {
  version: "0.3.3",
  notes: "wasfun.lol overlay 0.3.3 · data 26.21",
  pub_date: "2026-10-29T22:39:24.351Z",
  platforms: {},
};

const answer = (body: unknown, ok = true) =>
  (async () => ({ ok, json: async () => body }) as Response) as unknown as typeof fetch;

describe("the overlay page's current version line", () => {
  test("reads the version and date from the latest release's manifest", async () => {
    expect(await fetchLatestOverlayRelease("https://x.test/latest.json", answer(MANIFEST), {})).toEqual({
      version: "0.3.3",
      publishedAt: "2026-10-29T22:39:24.351Z",
    });
  });

  test("names no version when the manifest is missing, odd, or the fetch fails", async () => {
    expect(await fetchLatestOverlayRelease("u", answer(MANIFEST, false), {})).toBeNull();
    expect(await fetchLatestOverlayRelease("u", answer({ version: "latest" }), {})).toBeNull();
    const failing = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await fetchLatestOverlayRelease("u", failing, {})).toBeNull();
    expect(parseLatestRelease({ version: "0.3.3", pub_date: "soon" })).toBeNull();
  });

  test("names no version when an env var pins the download to another file", async () => {
    expect(downloadPinned({ MAYHEM_OVERLAY_MAC_URL: "https://x.test/old.zip" })).toBe(true);
    expect(await fetchLatestOverlayRelease("u", answer(MANIFEST), { MAYHEM_OVERLAY_WINDOWS_URL: "w" })).toBeNull();
  });

  test("the page shows the line next to the download buttons, from the latest release", () => {
    const source = readFileSync(path.join(process.cwd(), "src/app/[locale]/overlay/page.tsx"), "utf8");
    expect(source).toContain("fetchLatestOverlayRelease(`${LATEST_RELEASE}/latest.json`)");
    expect(source).toMatch(/release && \([\s\S]*?t\("currentVersion"/);
  });
});
