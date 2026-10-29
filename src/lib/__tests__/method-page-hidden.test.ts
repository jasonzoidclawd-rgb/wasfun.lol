import { describe, expect, test, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: () => undefined,
}));

import { generateMetadata } from "@/app/[locale]/method/page";

describe("method page", () => {
  test("is told to stay out of search results (owner, 2026-10-28: not shown anywhere)", async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: "zh-TW" }) });
    expect(meta.robots).toMatchObject({ index: false });
  });
});
