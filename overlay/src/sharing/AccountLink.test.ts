import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { afterPoll, LINK_POLL_MS } from "./AccountLink";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf-8");

describe("account link", () => {
  it("moves from a shown code to linked or expired, and waits while pending", () => {
    const shown = { step: "code", code: "K7QM-2RTW" } as const;
    expect(afterPoll(shown, "pending")).toBe(shown);
    expect(afterPoll(shown, "linked")).toEqual({ step: "linked" });
    expect(afterPoll(shown, "expired")).toEqual({ step: "expired" });
    // A late answer for a code no longer shown changes nothing.
    expect(afterPoll({ step: "idle" }, "linked")).toEqual({ step: "idle" });
  });

  it("asks within the server's budget of 120 asks over a code's ten minutes", () => {
    const server = read("../../../src/lib/api/telemetry.ts");
    expect(server).toContain("const DEVICE_EXCHANGE_LIMIT = { limit: 120, windowMs: 10 * 60_000 };");
    expect((10 * 60_000) / LINK_POLL_MS).toBeLessThanOrEqual(120);
  });

  it("calls only commands the app registers, and the sharing page shows it after the terms", () => {
    const page = read("./AccountLink.tsx");
    const lib = read("../../src-tauri/src/lib.rs");
    const commands = [...page.matchAll(/invoke<[^(]*>\("([a-z_]+)"/g)].map((match) => match[1]);
    expect(new Set(commands)).toEqual(
      new Set(["get_account_link", "start_account_link", "poll_account_link", "unlink_account"]),
    );
    for (const command of commands) expect(lib, command).toContain(`collector::${command},`);
    expect(read("./Sharing.tsx")).toContain("{accepted && <AccountLink strings={strings} />}");
  });

  it("the collector names the player's row only when linked or alongside rounds", () => {
    const collector = read("../../src-tauri/src/collector.rs");
    expect(collector).toContain("if own_row || !rounds.is_empty() {");
    expect(collector).toContain("export_game(&detail, catalog, puuid, &runtime.picks, state.account_linked())");
  });
});
