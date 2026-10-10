import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OVERLAY_TEST_MODE, TEST_MEMBER_SNAPSHOT } from "./testMode";

describe("overlay test mode", () => {
  it("is off unless WASFUN_OVERLAY_TEST=1", () => {
    expect(OVERLAY_TEST_MODE).toBe(process.env.WASFUN_OVERLAY_TEST === "1");
  });

  it("uses the checked-in m4 model config", () => {
    const fixture = JSON.parse(
      readFileSync(
        new URL("../../docs/handoffs/fixtures/m4/model-config.json", import.meta.url),
        "utf8",
      ),
    );
    expect(TEST_MEMBER_SNAPSHOT.modelConfig).toEqual(fixture);
  });
});
