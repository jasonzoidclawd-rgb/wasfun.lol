import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RatesNote } from "./RatesNote";

beforeEach(() => vi.stubGlobal("navigator", { language: "en-US" }));
afterEach(() => vi.unstubAllGlobals());

describe("RatesNote", () => {
  it("says the rates are missing, with the status", () => {
    const markup = renderToStaticMarkup(<RatesNote error="Rates request failed: HTTP 429" />);
    expect(markup).toContain("Live rates unavailable (HTTP 429) · grades only");
    expect(markup).toContain("rates-note");
  });
});
