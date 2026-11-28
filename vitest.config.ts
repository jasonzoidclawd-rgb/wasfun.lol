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
    // before Vitest forks parallel test workers; per-file beforeAll hooks race while
    // sync-data removes and rewrites that shared directory.
    globalSetup: ["./scripts/vitest-global-setup.mjs"],
    environment: "node",
    include: ["src/**/*.test.ts", "overlay/src/**/*.test.ts", "mcp/**/*.test.ts"],
    // The score-pack and overlay-engine suites are CPU-heavy. This repo runs two
    // self-hosted Actions agents on one Mac mini, so the default worker count lets
    // independent test files saturate the same CPU and makes unrelated tests time out.
    maxWorkers: 2,
    testTimeout: 60_000,
    // next-intl's middleware imports "next/server" without the .js that Node's
    // ESM loader needs; run it through Vite's resolver (proxy-locale-cache.test.ts).
    server: { deps: { inline: ["next-intl"] } },
  },
});
