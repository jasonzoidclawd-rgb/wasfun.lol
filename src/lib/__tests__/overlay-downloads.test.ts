import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  availableOverlayPlatforms,
  handleOverlayDownload,
  handleOverlayManifest,
  handleOverlayReleaseFile,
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

describe("overlay files served from wasfun.lol (owner request 2026-12-17)", () => {
  async function releaseFolder(version = "0.3.21") {
    const { mkdtempSync, mkdirSync, writeFileSync, chmodSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const root = mkdtempSync(path.join(tmpdir(), "wasfun-downloads-"));
    chmodSync(root, 0o755);
    mkdirSync(path.join(root, version), { mode: 0o755 });
    for (const name of ["wasfun.lol_x64-setup.exe", "wasfun.lol_aarch64.zip", `wasfun.lol_${version}_x64-setup.exe`, `wasfun.lol_${version}_aarch64.app.tar.gz`]) {
      writeFileSync(path.join(root, version, name), `bytes of ${name}`, { mode: 0o644 });
    }
    const manifest = {
      version,
      platforms: { "windows-x86_64": { signature: "sig", url: `https://wasfun.lol/api/downloads/overlay/files/${version}/wasfun.lol_${version}_x64-setup.exe` } },
    };
    writeFileSync(path.join(root, "latest.json"), JSON.stringify(manifest), { mode: 0o644 });
    writeFileSync(path.join(root, "current.json"), JSON.stringify({ version }), { mode: 0o644 });
    return root;
  }

  async function files() {
    return import("../api/overlay-files");
  }

  test("the button gets the current release's installer from the site, and the download is counted by country", async () => {
    const { currentInstaller } = await files();
    const root = await releaseFolder();
    const counted: unknown[] = [];
    const response = await handleOverlayDownload(
      new Request("https://wasfun.lol/api/downloads/overlay?platform=windows", { headers: { "cf-ipcountry": "CN" } }),
      deps({
        localInstaller: (platform) => currentInstaller(root, platform),
        countDownload: async (...args) => {
          counted.push(args);
        },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("wasfun.lol_x64-setup.exe");
    expect(await response.text()).toBe("bytes of wasfun.lol_x64-setup.exe");
    expect(counted).toEqual([["CN", "windows", "installer"]]);
  });

  test("with no release on the site the button still goes to GitHub, and still counts", async () => {
    const counted: unknown[] = [];
    const response = await handleOverlayDownload(
      get("mac"),
      deps({ localInstaller: async () => null, countDownload: async (...args) => void counted.push(args) }),
    );
    expect(response.status).toBe(302);
    expect(counted).toEqual([[null, "mac", "installer"]]);
  });

  test("a failed count never fails the download", async () => {
    const response = await handleOverlayDownload(get("windows"), deps({ countDownload: async () => { throw new Error("db down"); } }));
    expect(response.status).toBe(302);
  });

  test("the updater manifest is served when it names the current release, else 404 so the updater reads GitHub", async () => {
    const { currentManifest } = await files();
    const { writeFileSync } = await import("node:fs");
    const root = await releaseFolder();
    const manifestRequest = new Request("https://wasfun.lol/api/downloads/overlay/latest.json?target=darwin");
    const counted: unknown[] = [];
    const ok = await handleOverlayManifest(manifestRequest, deps({ localManifest: () => currentManifest(root), countDownload: async (...a) => void counted.push(a) }));
    expect(ok.status).toBe(200);
    expect((await ok.json()).version).toBe("0.3.21");
    expect(counted).toEqual([[null, "mac", "manifest"]]);

    writeFileSync(path.join(root, "current.json"), JSON.stringify({ version: "0.3.22" }));
    expect((await handleOverlayManifest(manifestRequest, deps({ localManifest: () => currentManifest(root) }))).status).toBe(404);
    expect((await handleOverlayManifest(manifestRequest, deps())).status).toBe(404);
  });

  test("only the files a release publishes are served, by exact name and version", async () => {
    const { releaseFile } = await files();
    const root = await releaseFolder();
    const serve = (version: string, name: string) =>
      handleOverlayReleaseFile(new Request("https://wasfun.lol/x"), deps({ localReleaseFile: (v, n) => releaseFile(root, v, n) }), version, name);
    const ok = await serve("0.3.21", "wasfun.lol_0.3.21_aarch64.app.tar.gz");
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("bytes of wasfun.lol_0.3.21_aarch64.app.tar.gz");
    for (const [version, name] of [
      ["0.3.21", "wasfun.lol_0.3.20_x64-setup.exe"],
      ["0.3.21", "../current.json"],
      ["..", "wasfun.lol_0.3.21_x64-setup.exe"],
      ["0.3.21", "latest.json"],
      ["0.3.20", "wasfun.lol_0.3.20_x64-setup.exe"],
    ]) {
      expect((await serve(version, name)).status, `${version}/${name}`).toBe(404);
    }
  });

  test("a folder or file anyone can write is never served", async () => {
    const { currentInstaller, releaseFile } = await files();
    const { chmodSync } = await import("node:fs");
    const root = await releaseFolder();
    chmodSync(path.join(root, "0.3.21", "wasfun.lol_x64-setup.exe"), 0o666);
    expect(await currentInstaller(root, "windows")).toBeNull();
    expect(await currentInstaller(root, "mac")).not.toBeNull();
    chmodSync(path.join(root, "0.3.21"), 0o777);
    expect(await releaseFile(root, "0.3.21", "wasfun.lol_aarch64.zip")).toBeNull();
  });
});
