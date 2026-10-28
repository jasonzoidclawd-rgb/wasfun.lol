import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RatesNote } from "./RatesNote";

beforeEach(() => vi.stubGlobal("navigator", { language: "en-US" }));
afterEach(() => vi.unstubAllGlobals());

describe("RatesNote", () => {
  it("says the rates are missing, with the status, where it is put", () => {
    const markup = renderToStaticMarkup(
      <RatesNote error="Rates request failed: HTTP 429" position={{ left: "50%", top: "40px" }} />,
    );
    expect(markup).toContain("Live rates unavailable (HTTP 429) · grades only");
    expect(markup).toContain("left:50%");
    expect(markup).toContain("rates-note");
  });
});
