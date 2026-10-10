// DEV-ONLY overlay test mode (WASFUN_OVERLAY_TEST=1 with `tauri dev`).
// Skips the consent/collector/main/popup windows and member sign-in so the
// in-game overlay can be tried on a real game. `import.meta.env.DEV` makes it
// dead code in `vite build`; the Rust half is behind `debug_assertions`.
// Consent is never written to disk: the collector itself stays unconsented.
/// <reference types="vite/client" />
import { DEFAULT_MODEL_CONFIG } from "./decision/model-config";
import type { MemberSnapshot } from "./auth/member";

// Declared here, not in vite-env.d.ts: the root Next/vitest program also compiles
// this file (through auth/member.ts) and does not load the overlay's .d.ts files.
declare const __WASFUN_OVERLAY_TEST__: boolean;

// The root vitest run (`npm test`) collects overlay tests without this define.
export const OVERLAY_TEST_MODE =
  import.meta.env.DEV &&
  typeof __WASFUN_OVERLAY_TEST__ !== "undefined" &&
  __WASFUN_OVERLAY_TEST__;

// Identical to docs/handoffs/fixtures/m4/model-config.json (pinned by testMode.test.ts).
export const TEST_MEMBER_SNAPSHOT: MemberSnapshot = {
  enabled: true,
  accessKind: "trial",
  modelConfig: DEFAULT_MODEL_CONFIG,
};
