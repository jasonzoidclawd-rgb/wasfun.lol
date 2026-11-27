import { execFileSync } from "node:child_process";

// Shared generated files must be ready before Vitest forks parallel test workers.
export default function setupOverlayTestData() {
  execFileSync(process.execPath, ["overlay/scripts/sync-data.mjs"], {
    cwd: process.cwd(),
    stdio: "pipe",
  });
}
