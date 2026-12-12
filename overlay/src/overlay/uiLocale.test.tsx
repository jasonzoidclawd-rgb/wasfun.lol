import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Badge } from "./Badge";
import { RatesNote } from "./RatesNote";
import { UiLocaleScope, uiLocaleOf } from "./uiLocale";
import { localizedPending, localizedRatesDown } from "../model/presentation";

// Visitor report 2026-12-12-2470a180: a Korean player on a Mac asked for Korean in the overlay.
// The overlay read card names in the client's language but wrote its own words in the system's.
beforeEach(() => vi.stubGlobal("navigator", { language: "en-US" }));
afterEach(() => vi.unstubAllGlobals());

describe("overlay label language", () => {
  it("is the client's language when known, else the system's", () => {
    expect(uiLocaleOf("ko", "en-US")).toBe("ko");
    expect(uiLocaleOf(null, "en-US")).toBe("en-US");
    expect(uiLocaleOf(undefined, "de-DE")).toBe("de-DE");
  });

  it("writes badge labels in a Korean client's language on an English system", () => {
    const pending = (gameLanguage: string | null) =>
      renderToStaticMarkup(
        <UiLocaleScope gameLanguage={gameLanguage}>
          <Badge tier={null} rate={null} reroll={null} pick={null} column={1} />
        </UiLocaleScope>,
      );
    expect(localizedPending("ko", false).word).not.toBe(localizedPending("en", false).word);
    expect(pending("ko")).toContain(localizedPending("ko", false).word);
    expect(pending(null)).toContain(localizedPending("en", false).word);
  });

  it("keeps the system's language outside a scope (unchanged for the other windows)", () => {
    expect(renderToStaticMarkup(<RatesNote error="HTTP 429" />)).toContain(localizedRatesDown("en-US", "HTTP 429"));
    expect(
      renderToStaticMarkup(
        <UiLocaleScope gameLanguage="ko">
          <RatesNote error="HTTP 429" />
        </UiLocaleScope>,
      ),
    ).toContain(localizedRatesDown("ko", "HTTP 429"));
  });
});
