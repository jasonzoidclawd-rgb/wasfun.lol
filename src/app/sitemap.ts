import type { MetadataRoute } from "next";
import { readFile } from "fs/promises";
import path from "path";
import { localizedUrl, languageAlternates } from "@/lib/site";
import { routing } from "@/i18n/routing";
import { resolvePatchNotesLastModified } from "@/lib/patch-notes/seo";
import { patchDetailRoute } from "@/lib/patch-notes/routes";
import type { PatchNotesData } from "@/lib/types";
import { itemIdentifier, mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import { overlayDownloadEnabled } from "@/lib/plans/flags";
import { getGuide, guideParams } from "@/lib/guides/catalog";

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
  "/advisor",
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
      augments?: { slug: string }[];
    };
    return (data.augments ?? []).map((augment) => augment.slug);
  } catch {
    return [];
  }
}

async function itemIdentifiers(): Promise<string[]> {
  try {
    const file = path.join(process.cwd(), "public", "data", "items.json");
    // Mayhem items only: other modes' copies redirect to them (items/[identifier]).
    const { exclusive, items } = mayhemCatalog(JSON.parse(await readFile(file, "utf-8")) as ItemsFile);
    return [...exclusive, ...items].flatMap((item) => itemIdentifier(item) ?? []);
  } catch {
    return [];
  }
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

/** Each patch page with its own publish date: an older patch never claims the newest one's. */
async function patchNoteRoutes(): Promise<Map<string, Date | null>> {
  try {
    const file = path.join(process.cwd(), "public", "data", "patch-notes.json");
    const data = JSON.parse(await readFile(file, "utf-8")) as PatchNotesData;
    return new Map(
      (data.patches ?? []).map((patch) => {
        const date = new Date(patch.publishedAt || patch.released || "");
        return [patchDetailRoute(patch.version), Number.isNaN(date.getTime()) ? null : date] as const;
      }),
    );
  } catch {
    return new Map();
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [
    slugs,
    augmentIds,
    itemIds,
    patchRoutes,
    publicDataLastModified,
    patchNoteLastModified,
  ] = await Promise.all([
    championSlugs(),
    augmentSlugs(),
    itemIdentifiers(),
    patchNoteRoutes(),
    publicMetaLastModified(),
    patchNotesLastModified(),
  ]);

  const paths: string[] = [
    ...STATIC_PATHS,
    // indexed only while there is something to download (overlay/page.tsx)
    ...(overlayDownloadEnabled() ? ["/overlay"] : []),
    ...slugs.map((slug) => `/champions/${slug}`),
    ...slugs.map((slug) => `/pick/${slug}`),
    ...slugs.map((slug) => `/champions/${slug}/plan`),
    ...augmentIds.map((slug) => `/augments/${slug}`),
    ...itemIds.map((identifier) => `/items/${identifier}`),
    ...patchRoutes.keys(),
  ];

  // a guide exists only in the languages it is written in, dated by its own text
  const guides: MetadataRoute.Sitemap = guideParams().flatMap(({ locale, slug }) => {
    const guide = getGuide(slug, locale);
    if (!guide) return [];
    const p = `/guides/${slug}`;
    return [{ url: localizedUrl(p, locale), lastModified: new Date(`${guide.updated}T00:00:00Z`), alternates: { languages: languageAlternates(p, guide.locales) } }];
  });

  const pages: MetadataRoute.Sitemap = paths.flatMap((p) =>
    routing.locales.map((locale) => {
      const lastModified =
        patchRoutes.get(p) ??
        (p === "/patch-notes" || p.startsWith("/patch-notes/")
          ? patchNoteLastModified ?? publicDataLastModified ?? undefined
          : publicDataLastModified ?? undefined);

      return {
        url: localizedUrl(p, locale),
        lastModified,
        alternates: { languages: languageAlternates(p) },
      };
    }),
  );
  return [...pages, ...guides];
}
