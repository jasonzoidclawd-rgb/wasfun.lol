import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * 2026-11-27 16:15Z: the Mini's disk filled while an overlay cross-build (cargo,
 * several GiB of target/), a `next build` (.next, 5,602 pages) and a video
 * render ran together; two CI runs died with ENOSPC. build-lock.sh already
 * serialised `next build`; the tauri release builds now take the same slot, so
 * a cargo build and a next build never write at once.
 */
const root = process.cwd();

for (const file of ["overlay-builds.yml", "release-overlay.yml"]) {
  describe(`${file} tauri builds`, () => {
    const text = readFileSync(path.join(root, ".github/workflows", file), "utf-8");
    // every step line that starts a tauri build (comments and prose excluded)
    const builds = text.split("\n").filter((line) => /\bnpx tauri build\b/.test(line) && !line.trim().startsWith("#"));

    test("there are builds to check", () => {
      expect(builds.length).toBeGreaterThanOrEqual(2);
    });

    test("each one runs inside the Mini's build lock", () => {
      for (const line of builds) {
        expect(line, line).toMatch(/build-lock\.sh"?\s+npx tauri build/);
      }
    });

    // 2026-11-27 17:10Z: the disk filled again while `cargo test` compiled the
    // debug target (and a deploy build ran); three jobs died with ENOSPC. Any
    // cargo run that writes a target/ directory takes the same slot.
    test("cargo test and cargo xwin check run inside the lock too", () => {
      const cargo = text
        .split("\n")
        .filter((line) => /^\s*(run:\s*)?(cargo test|cargo xwin check)\b/.test(line) || /build-lock\.sh"?\s+cargo\b/.test(line));
      const bare = text
        .split("\n")
        .filter((line) => /^\s*run:\s*(cargo test|cargo xwin check)\b/.test(line));
      expect(bare, bare.join("\n")).toEqual([]);
      expect(cargo.length).toBeGreaterThanOrEqual(1);
    });
  });
}
