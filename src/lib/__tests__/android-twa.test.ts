import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { SITE_URL } from "../site";

/**
 * The Android app (mobile/android) is a Trusted Web Activity: it opens the
 * live site, so its few site-bound values must match the web app manifest.
 * The APK itself is built and inspected by .github/workflows/android-app.yml.
 */
const ROOT = path.resolve(__dirname, "../../..");
const ANDROID = path.join(ROOT, "mobile", "android");
const read = (...parts: string[]) => readFileSync(path.join(...parts), "utf8");

const twa = JSON.parse(read(ANDROID, "twa.json")) as {
  packageId: string;
  host: string;
  launchPath: string;
  launcherName: string;
  themeColor: string;
  backgroundColor: string;
  versionCode: number;
  versionName: string;
};
const webManifest = JSON.parse(read(ROOT, "public", "manifest.json")) as {
  start_url: string;
  theme_color: string;
  background_color: string;
};

describe("Android TWA config", () => {
  test("opens the production site at the web manifest's start URL", () => {
    expect(twa.host).toBe(new URL(SITE_URL).host);
    expect(twa.launchPath).toBe(webManifest.start_url);
  });

  test("uses the web manifest's colours, so the splash and bars match the site", () => {
    expect(twa.themeColor.toLowerCase()).toBe(webManifest.theme_color.toLowerCase());
    expect(twa.backgroundColor.toLowerCase()).toBe(webManifest.background_color.toLowerCase());
  });

  test("writes the brand in capitals and keeps a store-safe package id", () => {
    expect(twa.launcherName).toBe("WASFUN.LOL");
    expect(twa.packageId).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
    expect(Number.isInteger(twa.versionCode) && twa.versionCode > 0).toBe(true);
  });

  test("the Android manifest takes the launch URL and host from twa.json, not a copy", () => {
    const manifest = read(ANDROID, "app", "src", "main", "AndroidManifest.xml");
    expect(manifest).toContain('android:value="${launchUrl}"');
    expect(manifest).toContain('android:host="${hostName}"');
    expect(manifest).not.toMatch(/https:\/\/wasfun\.lol/);
  });

  test("every launcher density has the legacy icon and the adaptive foreground", () => {
    for (const density of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
      for (const file of ["ic_launcher.png", "ic_launcher_foreground.png"]) {
        expect(existsSync(path.join(ANDROID, "app", "src", "main", "res", `mipmap-${density}`, file)), `${density}/${file}`).toBe(true);
      }
    }
  });

  // The site's half of the link that hides the browser bar. It can only be
  // written once a release signing key exists; until then the app shows a
  // small URL bar, which is the documented fallback, not an error.
  test("assetlinks.json, once present, names this app and a signing fingerprint", () => {
    const file = path.join(ROOT, "public", ".well-known", "assetlinks.json");
    if (!existsSync(file)) return;
    const statements = JSON.parse(readFileSync(file, "utf8")) as {
      relation: string[];
      target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] };
    }[];
    const app = statements.find((s) => s.target.namespace === "android_app" && s.target.package_name === twa.packageId);
    expect(app?.relation).toContain("delegate_permission/common.handle_all_urls");
    expect(app?.target.sha256_cert_fingerprints.length).toBeGreaterThan(0);
    for (const fp of app?.target.sha256_cert_fingerprints ?? []) expect(fp).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});
