import type { MetadataRoute } from "next";
import { readFile } from "fs/promises";
import path from "path";
import { localizedUrl, languageAlternates } from "@/lib/site";
import { routing } from "@/i18n/routing";
import { resolvePatchNotesLastModified } from "@/lib/patch-notes/seo";
import { patchDetailRoute } from "@/lib/patch-notes/routes";
import { patchChangeState } from "@/lib/patch-notes/digest";
import type { PatchNotesData } from "@/lib/types";
import { itemIdentifier, mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import { overlayDownloadEnabled } from "@/lib/plans/flags";
import { getGuide, guideParams } from "@/lib/guides/catalog";
import { augmentIndexable, championPlanIndexable, itemIndexable } from "@/lib/seo/indexing";

/**
 * Public, indexable routes (account/admin are excluded — see robots.ts).
 * Each emits one entry per locale with hreflang alternates so Google and AI
 * crawlers discover every localized version.
 */
const STATIC_PATHS = [
  "/",
  "/champions",
  "/tier-list",
  "/tier-list/prismatic",
  "/tier-list/gold",
  "/tier-list/silver",
  "/augments",
  "/items",
  "/patch-notes",
  "/guides",
  "/headliners",
  "/pick",
  "/damage-sim",
  "/tools",
  "/plan",
  "/about",
  "/privacy",
  "/terms",
  "/contact",
  "/feedback",
] as const;

async function championSlugs(): Promise<string[]> {
  try {
    const file = path.join(process.cwd(), "public", "data", "champions.json");
    const data = JSON.parse(await readFile(file, "utf-8")) as {
      champions?: { slug: string }[];
    };
    return (data.champions ?? []).map((c) => c.slug);
  } catch {
    return [];
  }
}

async function augmentSlugs(): Promise<string[]> {
  try {
    const file = path.join(process.cwd(), "public", "data", "augments.json");
    const data = JSON.parse(await readFile(file, "utf-8")) as {
      augments?: Parameters<typeof augmentIndexable>[0][];
    };
    // the rest are noindex: wiki text plus template (seo/indexing.ts)
    return (data.augments ?? []).filter(augmentIndexable).map((augment) => augment.slug);
  } catch {
    return [];
  }
}

async function itemIdentifiers(): Promise<string[]> {
  try {
    const file = path.join(process.cwd(), "public", "data", "items.json");
    // Mayhem-exclusive items only (owner decision 2026-12-03): standard
    // Summoner's Rift item pages stay reachable via internal build links, but
    // leaving ~2,900 low-intent SR item URLs out of items.xml concentrates
    // Googlebot crawl budget on augments, champions, guides and patch notes.
    // owner decision 2026-12-09: those are noindex too, except the ones search sends visitors to.
    const { exclusive, items } = mayhemCatalog(JSON.parse(await readFile(file, "utf-8")) as ItemsFile);
    const own = new Set(exclusive.flatMap((item) => itemIdentifier(item) ?? []));
    return [...exclusive, ...items].flatMap((item) => itemIdentifier(item) ?? []).filter((id) => itemIndexable(id, own));
  } catch {
    return [];
  }
}

/**
 * When the current structural patch's game text was first published
 * (pipeline-status.json `structural.published_at`, scripts/structural_clock.py).
 * Patch day changes every page's text while the statistics clock stays put.
 */
async function structuralLastModified(): Promise<Date | null> {
  try {
    const file = path.join(process.cwd(), "public", "data", "pipeline-status.json");
    const data = JSON.parse(await readFile(file, "utf-8")) as { structural?: { published_at?: string } };
    const value = data.structural?.published_at;
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  } catch {
    return null;
  }
}

/** The later of two dates; null only when both are unknown. */
export function latestDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

async function publicMetaLastModified(): Promise<Date | null> {
  try {
    const file = path.join(process.cwd(), "public", "data", "meta.json");
    const data = JSON.parse(await readFile(file, "utf-8")) as {
      scraped_at?: string;
    };
    const date = data.scraped_at ? new Date(data.scraped_at) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  } catch {
    return null;
  }
}

async function patchNotesLastModified(): Promise<Date | null> {
  try {
    const file = path.join(process.cwd(), "public", "data", "patch-notes.json");
    const data = JSON.parse(await readFile(file, "utf-8")) as PatchNotesData;
    return resolvePatchNotesLastModified(data);
  } catch {
    return null;
  }
}

/**
 * Pages whose text does not move with the data refresh: they carry no lastmod
 * rather than the statistics clock, which would claim a change twice a day.
 */
const UNDATED_PATHS: ReadonlySet<string> = new Set(["/about", "/privacy", "/terms", "/contact", "/feedback"]);

/**
 * Each patch page with its own publish date: an older patch never claims the newest one's.
 * A patch with no computed change list is left out (its page is noindex: [patch]/page.tsx).
 */
async function patchNoteRoutes(): Promise<Map<string, Date | null>> {
  try {
    const file = path.join(process.cwd(), "public", "data", "patch-notes.json");
    const data = JSON.parse(await readFile(file, "utf-8")) as PatchNotesData;
    return new Map(
      (data.patches ?? []).filter((patch) => patchChangeState(patch) !== "unavailable").map((patch) => {
        const date = new Date(patch.publishedAt || patch.released || "");
        return [patchDetailRoute(patch.version), Number.isNaN(date.getTime()) ? null : date] as const;
      }),
    );
  } catch {
    return new Map();
  }
}

/**
 * The sitemap is published as an index (/sitemap.xml) of one file per
 * section: the single 20 MB file (14k URLs, 200k hreflang links) sat at
 * "Couldn't fetch" in Search Console from Oct 28, and per-section files also
 * give Search Console a per-section indexing count.
 */
export const SITEMAP_SECTIONS = ["pages", "champions", "augments", "items"] as const;
export type SitemapSection = (typeof SITEMAP_SECTIONS)[number];

export function sitemapSectionOf(routePath: string): SitemapSection {
  if (routePath.startsWith("/champions/") || routePath.startsWith("/pick/")) return "champions";
  if (routePath.startsWith("/augments/")) return "augments";
  if (routePath.startsWith("/items/")) return "items";
  return "pages";
}

export async function sitemapSections(): Promise<Record<SitemapSection, MetadataRoute.Sitemap>> {
  const sections = Object.fromEntries(SITEMAP_SECTIONS.map((id) => [id, [] as MetadataRoute.Sitemap])) as Record<
    SitemapSection,
    MetadataRoute.Sitemap
  >;
  for (const { routePath, entry } of await taggedEntries()) sections[sitemapSectionOf(routePath)].push(entry);
  return sections;
}

/** Every page in the sitemap, all sections together. */
export async function sitemapEntries(): Promise<MetadataRoute.Sitemap> {
  return (await taggedEntries()).map(({ entry }) => entry);
}

async function taggedEntries(): Promise<{ routePath: string; entry: MetadataRoute.Sitemap[number] }[]> {
  const [
    slugs,
    augmentIds,
    itemIds,
    patchRoutes,
    statisticsLastModified,
    structuralPublishedAt,
    patchNoteLastModified,
  ] = await Promise.all([
    championSlugs(),
    augmentSlugs(),
    itemIdentifiers(),
    patchNoteRoutes(),
    publicMetaLastModified(),
    structuralLastModified(),
    patchNotesLastModified(),
  ]);
  // A data page changes when its numbers move (statistics) or its game text
  // moves to a new patch (structural): it is dated by whichever came last.
  const publicDataLastModified = latestDate(statisticsLastModified, structuralPublishedAt);

  const paths: string[] = [
    ...STATIC_PATHS,
    // indexed only while there is something to download (overlay/page.tsx)
    ...(overlayDownloadEnabled() ? ["/overlay"] : []),
    ...slugs.map((slug) => `/champions/${slug}`),
    // no /pick/<champion>: those pages are noindex (pick/[slug]/page.tsx)
    // Plan tabs only where search sends visitors: the rest are noindex (seo/indexing.ts)
    ...slugs.filter(championPlanIndexable).map((slug) => `/champions/${slug}/plan`),
    ...augmentIds.map((slug) => `/augments/${slug}`),
    ...itemIds.map((identifier) => `/items/${identifier}`),
    ...patchRoutes.keys(),
  ];

  // a guide exists only in the languages it is written in, dated by its own text
  const guides = guideParams().flatMap(({ locale, slug }) => {
    const guide = getGuide(slug, locale);
    if (!guide) return [];
    const p = `/guides/${slug}`;
    return [{ routePath: p, entry: { url: localizedUrl(p, locale), lastModified: new Date(`${guide.updated}T00:00:00Z`), alternates: { languages: languageAlternates(p, guide.locales) } } }];
  });

  const pages = paths.flatMap((p) =>
    routing.locales.map((locale) => {
      const lastModified = UNDATED_PATHS.has(p)
        ? undefined
        : patchRoutes.get(p) ??
          (p === "/patch-notes" || p.startsWith("/patch-notes/")
            ? patchNoteLastModified ?? publicDataLastModified ?? undefined
            : publicDataLastModified ?? undefined);

      return {
        routePath: p,
        entry: { url: localizedUrl(p, locale), lastModified, alternates: { languages: languageAlternates(p) } },
      };
    }),
  );
  return [...pages, ...guides];
}
