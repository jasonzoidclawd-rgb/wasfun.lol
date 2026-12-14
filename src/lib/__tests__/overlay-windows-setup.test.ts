import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "use-intl/core";
import { afterEach, expect, test, vi } from "vitest";
import { routing } from "@/i18n/routing";
import OverlayPage from "@/app/[locale]/overlay/page";

const state = vi.hoisted(() => ({ locale: "en", downloads: true, windows: true }));
const messages = () => JSON.parse(readFileSync(`messages/${state.locale}.json`, "utf8"));
vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => { state.locale = locale; },
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: state.locale, messages: messages(), namespace, onError(error) { throw error; } }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Windows NT 10.0; Win64; x64" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ auth: { getUser: () => ({ data: { user: null } }) } }) }));
vi.mock("@/components/membership/AccountClient", () => ({ LinkDeviceForm: () => null }));
vi.mock("@/i18n/navigation", () => ({ Link: "a" }));
vi.mock("@/lib/api/deps", () => ({
  LATEST_RELEASE: "https://example.invalid",
  createOverlayDownloadDeps: () => ({ artifactUrl: (p: string) => p === "windows" && !state.windows ? null : "https://example.invalid" }),
}));
vi.mock("@/lib/plans/flags", () => ({ deviceLinkEnabled: () => false, overlayDownloadEnabled: () => state.downloads }));
vi.mock("@/lib/overlay/latest-release", () => ({ fetchLatestOverlayRelease: async () => null }));
vi.mock("@/lib/overlay/changelog", () => ({ changelogFor: () => [] }));
vi.mock("@/lib/guides/catalog", () => ({ getGuide: () => null }));

const render = async (locale: string) => renderToStaticMarkup(await OverlayPage({ params: Promise.resolve({ locale }) }));
afterEach(() => { state.windows = state.downloads = true; });

test.each(routing.locales)("Windows setup is localized and visible without signing in (%s)", async (locale) => {
  const html = await render(locale);
  const download = html.split('id="get"')[1].split("</section>")[0];
  expect(download).toContain('data-track-section="overlay-download"');
  expect(download).toContain('data-platform="windows"');
  expect(download).toContain("WeGame");
  if (locale === "en") expect(download).toContain("turn off shop imports in the system tray");
  expect(download).toContain('href="#overlay-setup"');
  expect(html).toContain('id="overlay-setup"');
  expect(html).not.toContain("Run anyway");
  if (locale === "zh-CN") {
    expect(download).toContain("国服");
    expect(download).toContain("尚未");
    expect(download).toContain("在系统托盘中关闭");
    expect(html).not.toContain("仍要运行");
  }
});

test("a Mac-only page or a closed download gate never offers a WeGame installation", async () => {
  state.windows = false;
  expect(await render("zh-CN")).not.toContain("WeGame");
  state.windows = true;
  state.downloads = false;
  const closed = await render("zh-CN");
  expect(closed).not.toContain("WeGame");
  expect(closed).not.toContain('data-track-section="overlay-download"');
});
