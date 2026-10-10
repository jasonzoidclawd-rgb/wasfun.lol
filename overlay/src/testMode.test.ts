import { describe, expect, it } from "vitest";
import fixture from "../../docs/handoffs/fixtures/m4/model-config.json";
import { TEST_MEMBER_SNAPSHOT } from "./testMode";

describe("overlay test mode", () => {
  it("uses the checked-in m4 model config", () => {
    expect(TEST_MEMBER_SNAPSHOT.modelConfig).toEqual(fixture);
  });
});
