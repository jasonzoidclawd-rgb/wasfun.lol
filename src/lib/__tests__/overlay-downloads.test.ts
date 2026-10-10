import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  availableOverlayPlatforms,
  handleOverlayDownload,
  type OverlayDownloadApiDeps,
  type OverlayPlatform,
} from "../api/downloads";
import type { EntitlementRow } from "../entitlements/core";

const ACTIVE_TESTER: EntitlementRow = {
  kind: "overlay_tester",
  status: "active",
  starts_at: "2026-07-06T00:00:00Z",
  expires_at: "2026-07-09T00:00:00Z",
};

function deps(overrides: Partial<OverlayDownloadApiDeps> = {}): OverlayDownloadApiDeps {
  return {
    getUser: async () => ({ id: "user-1" }),
    listEntitlements: async () => [ACTIVE_TESTER],
    artifactUrl: (platform: OverlayPlatform) =>
      platform === "windows"
        ? "https://downloads.example.test/windows.exe"
        : "https://downloads.example.test/mac.dmg",
    now: () => new Date("2026-07-06T12:00:00Z"),
    ...overrides,
  };
}

function get(platform: string): Request {
  return new Request(`https://wasfun.lol/api/downloads/overlay?platform=${platform}`);
}

describe("handleOverlayDownload", () => {
  test("unauthenticated users cannot access the download route", async () => {
    const response = await handleOverlayDownload(get("windows"), deps({
      getUser: async () => null,
    }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthenticated" });
  });

  test("signed-in users without active download entitlement cannot access downloads", async () => {
    const response = await handleOverlayDownload(get("windows"), deps({
      listEntitlements: async () => [],
    }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "none" });
  });

  test("expired tester access cannot access downloads", async () => {
    const response = await handleOverlayDownload(get("windows"), deps({
      listEntitlements: async () => [
        {
          ...ACTIVE_TESTER,
          expires_at: "2026-07-05T00:00:00Z",
        },
      ],
    }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "expired" });
  });

  test("active tester access redirects to the configured Windows artifact", async () => {
    const response = await handleOverlayDownload(get("windows"), deps());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://downloads.example.test/windows.exe");
  });

  test("active tester access redirects to the configured Mac artifact", async () => {
    const response = await handleOverlayDownload(get("mac"), deps());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://downloads.example.test/mac.dmg");
  });

  test("unauthorized responses do not expose configured artifact URLs", async () => {
    const response = await handleOverlayDownload(get("windows"), deps({
      getUser: async () => null,
      artifactUrl: () => "https://downloads.example.test/private-token.exe?token=secret",
    }));

    const body = await response.text();
    expect(body).not.toContain("downloads.example.test");
    expect(body).not.toContain("secret");
  });

  test("authorized users get a safe error when an artifact URL is not configured", async () => {
    const response = await handleOverlayDownload(get("mac"), deps({
      artifactUrl: () => null,
    }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "download-unavailable" });
  });

  test("invalid platforms are rejected", async () => {
    const response = await handleOverlayDownload(get("linux"), deps());

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid-platform" });
  });
});

describe("account page overlay download wiring", () => {
  const source = readFileSync(
    path.join(process.cwd(), "src/app/[locale]/account/page.tsx"),
    "utf8",
  );

  test("renders download buttons only behind active overlay download entitlement", () => {
    expect(source).toContain("pickActiveOverlayDownloadEntitlement");
    expect(source).toContain("downloadVerdict.active");
    expect(source).toContain("/api/downloads/overlay?platform=windows");
    expect(source).toContain("/api/downloads/overlay?platform=mac");
  });

  test("offers a platform only when its installer is configured, and says so when none is", () => {
    expect(source).toContain("availableOverlayPlatforms(");
    expect(source).toContain('platforms.includes("windows")');
    expect(source).toContain('platforms.includes("mac")');
    expect(source).toContain('t("downloadUnavailable")');
  });

  test("the device-link form waits for an overlay build that shows a code", () => {
    expect(source).toContain("deviceLinkEnabled() &&");
  });

  test("the not-a-member link goes to the Membership page, not the gated Advisor", () => {
    expect(source).not.toMatch(/href="\/advisor"/);
    expect(source).toMatch(/href="\/membership"[\s\S]*lockedCta/);
  });

  test("does not render direct artifact environment variables in account HTML", () => {
    expect(source).not.toContain("MAYHEM_OVERLAY_WINDOWS_URL");
    expect(source).not.toContain("MAYHEM_OVERLAY_MAC_URL");
  });
});

describe("availableOverlayPlatforms", () => {
  test("lists only platforms with an artifact URL, Windows first", () => {
    expect(availableOverlayPlatforms((p) => (p === "windows" ? "https://x.test/w.exe" : null))).toEqual(["windows"]);
    expect(availableOverlayPlatforms(() => null)).toEqual([]);
    expect(availableOverlayPlatforms(() => "https://x.test/a")).toEqual(["windows", "mac"]);
  });
});

describe("browser refusals land on a page", () => {
  const html = (platform: string) =>
    new Request(`https://wasfun.lol/api/downloads/overlay?platform=${platform}`, {
      headers: { accept: "text/html,application/xhtml+xml" },
    });

  test("a signed-out click goes to the Account page to sign in", async () => {
    const response = await handleOverlayDownload(html("windows"), deps({ getUser: async () => null }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://wasfun.lol/account");
  });

  test("a click without access goes to the code section of the Membership page", async () => {
    const response = await handleOverlayDownload(html("windows"), deps({ listEntitlements: async () => [] }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://wasfun.lol/membership#code");
  });

  test("an unconfigured installer sends the browser back to the Account page", async () => {
    const response = await handleOverlayDownload(html("mac"), deps({ artifactUrl: () => null }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://wasfun.lol/account");
  });

  test("a bad platform is still a JSON 400 even for a browser", async () => {
    const response = await handleOverlayDownload(html("linux"), deps());
    expect(response.status).toBe(400);
  });
});
