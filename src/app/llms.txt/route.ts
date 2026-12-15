import { getTranslations } from "next-intl/server";
import { readPatchClocks } from "@/lib/data/clocks";
import { readAugmentsFile, readChampionsFile, readMetaFile } from "@/lib/data/read-public-file";
import { describeCatalogSource } from "@/lib/data/stats-provider-shared";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";
import { augmentIndexable, championPlanIndexable } from "@/lib/seo/indexing";
import { listGuides } from "@/lib/guides/catalog";
import { overlayDownloadEnabled } from "@/lib/plans/flags";

// Built once per deploy from the public catalog, like the sitemap.
export const dynamic = "force-static";

type Named = { slug: string; name: string };

export async function GET() {
  const [clocks, meta, champions, augments, t] = await Promise.all([
    readPatchClocks(),
    readMetaFile<{ source?: string }>().catch(() => null),
    readChampionsFile<{ champions?: Named[] }>().catch(() => null),
    readAugmentsFile<{ augments?: (Named & Parameters<typeof augmentIndexable>[0])[] }>().catch(() => null),
    getTranslations({ locale: "en", namespace: "footer" }),
  ]);
  const provider = describeCatalogSource(meta?.source);

  const body = buildLlmsTxt({
    patch: clocks.structuralPatch ?? undefined,
    statisticsPatch: clocks.statisticsPatch ?? undefined,
    refreshedAt: clocks.statisticsObservedAt ?? undefined,
    statsProvider: provider.id === "unknown" ? undefined : `${provider.name} (${provider.url})`,
    champions: (champions?.champions ?? []).map(({ name, slug }) => ({
      name, slug, includePlan: championPlanIndexable(slug),
    })),
    augments: (augments?.augments ?? []).filter(
      (augment) => augment.availability?.status === "confirmed_live" && augmentIndexable(augment),
    ),
    guides: listGuides("en").map(({ title, slug, patch }) => ({ name: title, slug, patch })),
    includeOverlay: overlayDownloadEnabled(),
    riotDisclaimer: t("riotDisclaimer"),
  });

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
