import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PickScreen } from "@/components/pick/PickScreen";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { readChampionsFile, readItemsFile } from "@/lib/data/read-public-file";
import { getStatsProvider } from "@/lib/data/stats-provider";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { buildItemIds, resolveBuildItems } from "@/lib/champions/champion-builds";
import { loadChampionStatsDetail } from "@/lib/champions/champion-stats-detail";
import type { ItemsFile } from "@/lib/items/catalog";
import { loadHeadliners, localizeHeadliners } from "@/lib/headliners";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { loadIconIndex, loadItemNames } from "@/lib/score/assets";
import { loadScorePack } from "@/lib/score/pack";
import { buildPickPayload } from "@/lib/score/pick-payload";
import { pageMetadata } from "@/lib/seo/page-metadata";

type Champ = LocalizedNameRecord & { slug: string; tier?: string | null };

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().
export const dynamicParams = true;

export async function generateStaticParams() {
  const { champions } = await readChampionsFile<{ champions: Champ[] }>();
  return PRERENDERED_LOCALES.flatMap((locale) => champions.map((c) => ({ locale, slug: c.slug })));
}

async function champion(slug: string): Promise<Champ | undefined> {
  const { champions } = await readChampionsFile<{ champions: Champ[] }>();
  return champions.find((c) => c.slug === slug);
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const c = await champion(slug);
  if (!c) return {};
  const t = await getTranslations({ locale, namespace: "pick" });
  const name = localizedName(c, locale);
  const route = `/pick/${slug}`;
  // A tool, not a search answer: 2,249 of these drew no impressions, so they stay
  // out of the index and the crawl goes to the augment pages (pick-champion-noindex.test.ts).
  return {
    ...pageMetadata({ locale, path: route, title: t("metaTitle", { champion: name }), description: t("metaDescription", { champion: name }) }),
    robots: { index: false, follow: true },
  };
}

export default async function PickPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const c = await champion(slug);
  if (!c) notFound();
  const t = await getTranslations("pick");
  const pack = loadScorePack();
  const payload = pack
    ? buildPickPayload({ pack, slug, locale, championRecord: c, icons: loadIconIndex(), items: loadItemNames() })
    : null;
  if (!payload) {
    // Kill switch off (or no data): no grade and no augment number is rendered.
    return (
      <ClientMessages scope="pick"><div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold">{localizedName(c, locale)}</h1>
        <p className="mt-4 text-[var(--color-text-secondary)]">{t("unavailable")}</p>
      </div></ClientMessages>
    );
  }
  // The same ARAMKit builds the Plan tab shows, ranked the same way.
  const builds = loadChampionStatsDetail(slug).builds;
  const pickBuilds = builds
    ? {
        builds,
        items: resolveBuildItems(buildItemIds(builds), await readItemsFile<ItemsFile>(), locale),
        source: getStatsProvider().name,
        minGames: PICK_MIN_GAMES,
      }
    : null;
  // Bands only exist in live games once the client ships them; a PBE preview stays on /headliners.
  const headlinerFile = await loadHeadliners();
  const headliners = headlinerFile?.channel === "latest" ? localizeHeadliners(headlinerFile, locale) : null;
  return <ClientMessages scope="pick"><PickScreen payload={payload} championTier={c.tier ?? null} headliners={headliners} builds={pickBuilds} /></ClientMessages>;
}
