import { describe, expect, it } from "vitest";
import { downloadPercent, failureReason, updateLine } from "./updateStatus";

const at = new Date(2026, 9, 29, 16, 5);

describe("updateLine", () => {
  it("always names the running version, and answers a check that found nothing", () => {
    expect(updateLine("0.3.0", { step: "idle" })).toBe("Version 0.3.0");
    expect(updateLine("0.3.0", { step: "checking" })).toBe("Version 0.3.0 · checking for updates…");
    expect(updateLine("0.3.0", { step: "current", at })).toBe("Version 0.3.0 · up to date (checked 16:05)");
  });

  it("follows an update from found to installed", () => {
    expect(updateLine("0.3.0", { step: "waiting", version: "0.3.1" })).toBe(
      "Version 0.3.0 · 0.3.1 installs when this game ends",
    );
    expect(updateLine("0.3.0", { step: "downloading", version: "0.3.1", percent: null })).toBe(
      "Version 0.3.0 · downloading 0.3.1…",
    );
    expect(updateLine("0.3.0", { step: "downloading", version: "0.3.1", percent: 42 })).toBe(
      "Version 0.3.0 · downloading 0.3.1… 42%",
    );
    expect(updateLine("0.3.0", { step: "installing", version: "0.3.1" })).toBe("Installing 0.3.1…");
  });

  it("says why a check failed, and how a test build gets onto the release", () => {
    expect(updateLine("0.3.0", { step: "failed", reason: "no connection", at })).toBe(
      "Version 0.3.0 · update check failed at 16:05 (no connection)",
    );
    expect(updateLine(null, { step: "local-build", release: null })).toBe(
      "This version (test build) · Check for updates installs the latest release",
    );
    expect(updateLine("0.3.0", { step: "local-build", release: "0.3.7" })).toBe(
      "Version 0.3.0 (test build) · Check for updates installs release 0.3.7",
    );
    expect(updateLine("0.3.3", { step: "store" })).toBe("Version 0.3.3 · updates come from the Microsoft Store");
  });

  it("fits the tray (90 characters) at its longest", () => {
    const longest = updateLine("10.10.10", {
      step: "failed",
      reason: failureReason(new Error("signature verification failed")),
      at,
    });
    expect(longest.length).toBeLessThanOrEqual(90);
  });
});

describe("failureReason", () => {
  it("turns the updater's errors into a few words", () => {
    expect(
      failureReason("None of the fallback platforms `[\"darwin-aarch64-app\", \"darwin-aarch64\"]` were found in the response `platforms` object"),
    ).toBe("no update for this computer yet");
    expect(failureReason(new Error("Could not fetch a valid release JSON from the remote"))).toBe(
      "the update server did not answer",
    );
    expect(failureReason("error sending request for url (https://github.com/…)")).toBe("no connection");
    expect(failureReason("minisign: signature verification failed")).toBe("the download's signature did not match");
    expect(failureReason("x".repeat(80))).toHaveLength(40);
  });
});

describe("downloadPercent", () => {
  it("is whole, capped at 100, and unknown without a size", () => {
    expect(downloadPercent(50, 200)).toBe(25);
    expect(downloadPercent(300, 200)).toBe(100);
    expect(downloadPercent(10, undefined)).toBeNull();
    expect(downloadPercent(10, 0)).toBeNull();
  });
});
