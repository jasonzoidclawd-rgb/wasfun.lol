import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { sitemapEntries as sitemap } from "@/lib/sitemap/entries";
import { routing } from "@/i18n/routing";
import { KEPT_BY_SEARCH, augmentIndexable } from "@/lib/seo/indexing";
import {
  buildPatchDetailStaticParams,
  patchDetailRoute,
} from "@/lib/patch-notes/routes";
import { resolvePatchNotesLastModified } from "@/lib/patch-notes/seo";
import { localizedUrl } from "@/lib/site";
import { patchChangeState } from "@/lib/patch-notes/digest";
import type { PatchNotesData } from "@/lib/types";
import patchNotesData from "../../../public/data/patch-notes.json";
import championsData from "../../../public/data/champions.json";
import augmentsData from "../../../public/data/augments.json";
import itemsData from "../../../public/data/items.json";

function lastModifiedIso(value: Date | string | undefined): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return new Date(value).toISOString();
  return "";
}

/** Patches with a computed change list: the only patch pages the sitemap advertises. */
const allPatches = (patchNotesData as unknown as PatchNotesData).patches ?? [];
const listedPatches = patchNotesData.patches.filter((_, i) => patchChangeState(allPatches[i]) !== "unavailable");
const thinPatches = patchNotesData.patches.filter((_, i) => patchChangeState(allPatches[i]) === "unavailable");

function routeUrls(route: string): string[] {
  return routing.locales.map((locale) => localizedUrl(route, locale));
}

describe("sitemap freshness", () => {
  test("leaves out the member-gated Advisor", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);

    expect(urls.filter((url) => new URL(url).pathname.endsWith("/advisor"))).toEqual([]);
  });

  test("contains localized patch-note list and detail routes from public data", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);
    const expectedListUrls = routeUrls("/patch-notes");
    const expectedDetailUrls = listedPatches.flatMap((patch) =>
      routeUrls(patchDetailRoute(patch.version)),
    );

    expect(urls).toEqual(expect.arrayContaining(expectedListUrls));
    expect(urls).toEqual(expect.arrayContaining(expectedDetailUrls));
    expect(urls.filter((url) => expectedListUrls.includes(url))).toHaveLength(
      routing.locales.length,
    );
    expect(urls.filter((url) => expectedDetailUrls.includes(url))).toHaveLength(
      listedPatches.length * routing.locales.length,
    );
  });

  test("leaves out patch pages with no computed change list (they are noindex)", async () => {
    const urls = new Set((await sitemap()).map((entry) => entry.url));
    for (const patch of thinPatches) {
      for (const url of routeUrls(patchDetailRoute(patch.version))) expect(urls.has(url), url).toBe(false);
    }
  });

  test("pages that do not move with the data refresh carry no lastmod, and feedback form stays out", async () => {
    const entries = await sitemap();
    for (const route of ["/about", "/privacy", "/terms", "/contact"]) {
      const own = entries.filter((entry) => routeUrls(route).includes(entry.url));
      expect(own).toHaveLength(routing.locales.length);
      for (const entry of own) expect(entry.lastModified, entry.url).toBeUndefined();
    }
    expect(entries.filter((entry) => new URL(entry.url).pathname.endsWith("/feedback"))).toEqual([]);
    const champions = entries.find((entry) => entry.url === localizedUrl("/champions", "en"));
    expect(champions?.lastModified).toBeDefined();
  });

  test("uses stable public patch-note timestamps for localized patch-note routes", async () => {
    const entries = await sitemap();
    const expectedPatchUrls = [
      ...routeUrls("/patch-notes"),
      ...listedPatches.flatMap((patch) =>
        routeUrls(patchDetailRoute(patch.version)),
      ),
    ];
    const patchEntries = entries.filter((entry) =>
      expectedPatchUrls.includes(entry.url),
    );
    const expectedLastModified =
      resolvePatchNotesLastModified(patchNotesData)?.toISOString();
    const now = Date.now();

    // the index carries the newest date; each patch page its own publish date
    const ownDate = (patch: (typeof patchNotesData.patches)[number]) => {
      const date = new Date(patch.publishedAt || patch.released || "");
      return Number.isNaN(date.getTime()) ? expectedLastModified : date.toISOString();
    };
    const expectedDates = [
      ...routeUrls("/patch-notes").map(() => expectedLastModified),
      ...listedPatches.flatMap((patch) => routeUrls(patchDetailRoute(patch.version)).map(() => ownDate(patch))),
    ];
    expect(
      expectedPatchUrls.map((url) => lastModifiedIso(patchEntries.find((entry) => entry.url === url)?.lastModified)),
    ).toEqual(expectedDates);
    const versions = new Set(patchNotesData.patches.map(ownDate));
    if (patchNotesData.patches.length > 1) expect(versions.size).toBeGreaterThan(1);

    for (const entry of patchEntries) {
      const modifiedAt = entry.lastModified?.valueOf();
      expect(modifiedAt, entry.url).toEqual(expect.any(Number));
      expect(Math.abs(now - modifiedAt!), entry.url).toBeGreaterThan(10 * 60_000);
    }
  });

  test("advertised patch detail URLs correspond to generated routes and default proxy coverage", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);
    const staticParams = buildPatchDetailStaticParams(
      patchNotesData,
      routing.locales,
    );
    const generatedUrls = new Set(
      staticParams.map(({ locale, patch }) =>
        localizedUrl(patchDetailRoute(patch), locale),
      ),
    );
    const expectedDetailUrls = listedPatches.flatMap((patch) =>
      routeUrls(patchDetailRoute(patch.version)),
    );
    const proxySource = readFileSync(
      path.join(process.cwd(), "src/proxy.ts"),
      "utf8",
    );

    expect(urls).toEqual(expect.arrayContaining(expectedDetailUrls));
    expect(expectedDetailUrls.every((url) => generatedUrls.has(url))).toBe(true);
    // Assert against the published set, not a literal patch number: the
    // patch-note window rolls forward every fortnight, so a pinned version
    // (previously 26.13) silently ages out of the feed and fails for a reason
    // that has nothing to do with the behaviour under test.
    expect(patchNotesData.patches.length).toBeGreaterThan(0);
    for (const patch of patchNotesData.patches) {
      expect(generatedUrls).toContain(
        localizedUrl(patchDetailRoute(patch.version), routing.defaultLocale),
      );
    }
    expect(proxySource).toContain('"/patch-notes/:path*"');
  });

  test("preserves champion, augment, and item sitemap entries", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);
    const champion = championsData.champions[0];
    // augment pages with only wiki text and template are noindex (template-pages-noindex.test.ts)
    const augment = augmentsData.augments.find(augmentIndexable)!;
    const item =
      itemsData.mayhemExclusive[0] ??
      itemsData.items.find((candidate) => candidate.id != null);
    if (!item) {
      throw new Error("items fixture must include at least one routable item");
    }

    expect(urls).toContain(localizedUrl(`/champions/${champion.slug}`, "en"));
    expect(urls).toContain(localizedUrl(`/augments/${augment.slug}`, "en"));
    expect(urls).toContain(
      localizedUrl(`/items/${item.slug ?? item.id}`, "en"),
    );
  });

  test("item sitemap advertises Mayhem-exclusive items only, leaving out standard SR items to protect crawl budget", async () => {
    const entries = await sitemap();
    const itemUrls = entries.map((entry) => entry.url).filter((url) => new URL(url).pathname.includes("/items/"));
    // plus the SR item pages Google sends visitors to (seo/search-kept.json), which stay indexed
    const kept = [...KEPT_BY_SEARCH].filter((p) => p.startsWith("/items/")).map((p) => p.slice("/items/".length));
    const exclusiveIds = new Set([...itemsData.mayhemExclusive.map((item) => item.slug), ...kept]);
    expect(exclusiveIds.size).toBeGreaterThan(0);
    expect(itemUrls).toHaveLength(exclusiveIds.size * routing.locales.length);
    for (const url of itemUrls) {
      const id = new URL(url).pathname.split("/items/")[1];
      expect(exclusiveIds.has(id), `unexpected non-exclusive item in sitemap: ${url}`).toBe(true);
    }
  });

  test("leaves out the method page, which is not shown anywhere (owner, 2026-10-28)", async () => {
    const entries = await sitemap();
    expect(entries.filter((entry) => entry.url.includes("/method"))).toEqual([]);
  });
});
