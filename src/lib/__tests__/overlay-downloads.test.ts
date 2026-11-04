import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  availableOverlayPlatforms,
  handleOverlayDownload,
  type OverlayDownloadApiDeps,
  type OverlayPlatform,
} from "../api/downloads";
function deps(overrides: Partial<OverlayDownloadApiDeps> = {}): OverlayDownloadApiDeps {
  return {
    artifactUrl: (platform: OverlayPlatform) =>
      platform === "windows"
        ? "https://downloads.example.test/windows.exe"
        : "https://downloads.example.test/mac.dmg",
    ...overrides,
  };
}

function get(platform: string): Request {
  return new Request(`https://wasfun.lol/api/downloads/overlay?platform=${platform}`);
}

describe("handleOverlayDownload", () => {
  test("anyone may download without signing in (owner decision 2026-11-04)", async () => {
    const response = await handleOverlayDownload(get("windows"), deps());

    expect(response.status).toBe(302);
  });

  test("the route never asks who is downloading", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/api/downloads.ts"), "utf8");
    expect(source).not.toContain("getUser");
    expect(source).not.toContain("unauthenticated");
  });

  test("a visitor is redirected to the configured Windows artifact", async () => {
    const response = await handleOverlayDownload(get("windows"), deps());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://downloads.example.test/windows.exe");
  });

  test("a visitor is redirected to the configured Mac artifact", async () => {
    const response = await handleOverlayDownload(get("mac"), deps());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://downloads.example.test/mac.dmg");
  });

  test("refusals do not expose configured artifact URLs", async () => {
    const response = await handleOverlayDownload(get("linux"), deps({
      artifactUrl: () => "https://downloads.example.test/private-token.exe?token=secret",
    }));

    const body = await response.text();
    expect(body).not.toContain("downloads.example.test");
    expect(body).not.toContain("secret");
  });

  test("visitors get a safe error when an artifact URL is not configured", async () => {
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

describe("overlay page is the one path to the download", () => {
  const source = readFileSync(path.join(process.cwd(), "src/app/[locale]/overlay/page.tsx"), "utf8");
  const account = readFileSync(path.join(process.cwd(), "src/app/[locale]/account/page.tsx"), "utf8");

  test("every visitor gets the download buttons, with no sign-in step first (owner decision 2026-11-04)", () => {
    expect(source).toContain("<OverlayDownloadButtons");
    expect(source).not.toContain("GoogleSignInButton");
    expect(source).not.toContain('t("stepSignIn")');
    expect(source).not.toContain("<RedeemForm");
  });

  test("offers a platform only when its installer is configured, and says so when none is", () => {
    expect(source).toContain("availableOverlayPlatforms(");
    expect(source).toContain("platforms={platforms}");
    expect(source).toContain('tm("downloadUnavailable")');
  });

  test("the Mac button carries the Gatekeeper way past an unnotarized app, right under it", () => {
    // Until the Mac app is notarized, macOS 15 offers only Done / Move to Trash (2026-10-30 report).
    expect(source).toMatch(/<OverlayDownloadButtons[\s\S]*?\/>\s*\)\}\s*\{platforms\.includes\("mac"\) && \([\s\S]*?t\("downloadMacGatekeeper"\)/);
  });

  test("Mac players get the whole setup as numbered steps, including the reopen and the after-update fix", () => {
    // Owner report 2026-10-30: the Mac app only worked after Open Anyway, the terms, Screen Recording
    // and a reopen; an ad-hoc signed update also needs the permission granted again.
    expect(source).toMatch(/platforms\.includes\("mac"\) && \(\s*<section[\s\S]*?t\("macTitle"\)[\s\S]*?<ol/);
    expect(source).toContain("macSteps = [\"install\", \"open\", \"terms\", \"record\", \"update\"]");
    expect(source).not.toContain('t("setupMac")');
  });

  test("the device-link form waits for an overlay build that shows a code", () => {
    expect(source).toContain("deviceLinkEnabled() &&");
  });

  test("the account page points at the overlay page instead of a second download block", () => {
    expect(account).toMatch(/href="\/overlay"/);
    expect(account).not.toContain("/api/downloads/overlay");
    expect(account).not.toMatch(/href="\/advisor"/);
    // Membership lives on the account page itself now (owner decision 2026-10-28).
    expect(account).not.toContain('href="/membership"');
    expect(account).toContain('id="plans"');
  });

  test("does not render direct artifact environment variables in page HTML", () => {
    for (const page of [source, account]) {
      expect(page).not.toContain("MAYHEM_OVERLAY_WINDOWS_URL");
      expect(page).not.toContain("MAYHEM_OVERLAY_MAC_URL");
    }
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

  test("a signed-out browser click goes straight to the installer", async () => {
    const response = await handleOverlayDownload(html("windows"), deps());
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://downloads.example.test/windows.exe");
  });

  test("an unconfigured installer sends the browser back to the overlay page", async () => {
    const response = await handleOverlayDownload(html("mac"), deps({ artifactUrl: () => null }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://wasfun.lol/overlay#get");
  });

  test("a bad platform is still a JSON 400 even for a browser", async () => {
    const response = await handleOverlayDownload(html("linux"), deps());
    expect(response.status).toBe(400);
  });
});
