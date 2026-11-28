import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    // These suites read the same generated overlay data directory. Generate it once
    // before Vitest starts workers; per-file beforeAll hooks race while sync-data
    // removes and rewrites that shared directory.
    globalSetup: ["./scripts/vitest-global-setup.mjs"],
    environment: "node",
    include: ["src/**/*.test.ts", "overlay/src/**/*.test.ts", "mcp/**/*.test.ts"],
    // The v3 score-pack suites are CPU-heavy; under parallel load light tests
    // can exceed the 5 s default without being slow themselves. With two CI
    // runners on one Mac, the heavy real-data tests reach 20 s too.
    testTimeout: 60_000,
    // next-intl's middleware imports "next/server" without the .js that Node's
    // ESM loader needs; run it through Vite's resolver (proxy-locale-cache.test.ts).
    server: { deps: { inline: ["next-intl"] } },
  },
});
