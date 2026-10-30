/** The change arrow never prints "±": the rendered-HTML lint (a CI gate) fails on it anywhere in page text. */
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, test } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { Delta } from "@/components/ui/broadcast";

const html = (value: number | null, locale = "en") =>
  renderToStaticMarkup(createElement(NextIntlClientProvider, { locale, messages: {} }, createElement(Delta, { value })));

describe("Delta", () => {
  test("a flat change reads as a bare 0.0, with no plus-minus sign", () => {
    for (const value of [0, 0.04, -0.04]) {
      const out = html(value);
      expect(out, String(value)).toContain("flat");
      expect(out, String(value)).toContain("0.0");
      expect(out, String(value)).not.toContain("±");
    }
  });

  test("up and down keep their screen-reader sign", () => {
    expect(html(0.3)).toContain('<span class="sr-only">+</span>0.3');
    expect(html(-0.3)).toContain('<span class="sr-only">−</span>0.3');
  });

  test("the number uses the page language's decimal mark", () => {
    expect(html(0.3, "de")).toContain('<span class="sr-only">+</span>0,3');
  });

  test("no measured change draws nothing", () => {
    expect(html(null)).toBe("");
  });
});
