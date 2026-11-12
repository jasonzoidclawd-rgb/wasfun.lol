import type { Metadata } from "next";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { HeadlinerStrip } from "@/components/patch-notes/HeadlinerStrip";
import { MayhemAugments } from "@/components/patch-notes/MayhemAugments";
import { MayhemLead } from "@/components/patch-notes/MayhemLead";
import { MidPatchUpdates } from "@/components/patch-notes/MidPatchUpdates";
import { PoolShifts } from "@/components/patch-notes/PoolShifts";
import { loadPoolShifts } from "@/lib/augments/pool-shifts";
import { getStatsProvider } from "@/lib/data/stats-provider";
import {
  PatchNotesView,
  type RemovedPatchAugment,
} from "@/components/patch-notes/PatchNotesView";
import { PbePreview, type PbePreviewData } from "@/components/patch-notes/PbePreview";
import { loadHeadliners } from "@/lib/headliners";
import type { PatchNotesData } from "@/lib/types";
import {
  readAugmentsFile,
  readPatchNotesFile,
  readPbePreviewFile,
} from "@/lib/data/read-public-file";
import type { Locale } from "@/i18n/routing";
import { localizedUrl } from "@/lib/site";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildPatchNotesJsonLd } from "@/lib/patch-notes/seo";
import { buildPatchHeroChrome, formatPatchDate } from "@/lib/patch-notes/chrome";
import { loadPatchEntityIndex } from "@/lib/patch-notes/load-entity-index";
import { pbePatchVersion } from "@/lib/patch-notes/pbe";
import { pageMetadata } from "@/lib/seo/page-metadata";

async function loadPatchNotes(): Promise<PatchNotesData | null> {
  try {
    return await readPatchNotesFile<PatchNotesData>();
  } catch {
    return null;
  }
}

async function loadPbePreview(): Promise<PbePreviewData | null> {
  try {
    return await readPbePreviewFile<PbePreviewData>();
  } catch {
    return null;
  }
}

async function loadAugmentRoster(): Promise<RemovedPatchAugment[]> {
  try {
    const data = await readAugmentsFile<{ augments: RemovedPatchAugment[] }>();
    return data.augments;
  } catch {
    return [];
  }
}

/**
 * `flags.lifecycle` collapses disabled / removed / unverified / candidate onto
 * "removed". Partition on the resolved verdict instead, and order by state
 * first: most lifecycle dates are genuinely unknown, so sorting by date would
 * order the table by an absent value.
 */
function notOfferedAugments(roster: RemovedPatchAugment[]): RemovedPatchAugment[] {
  const STATE_ORDER: Record<string, number> = {
    disabled: 0,
    removed: 1,
    unverified_legacy: 2,
    candidate_registry_present: 3,
  };
  return roster
    .filter(
      (augment) =>
        augment.availability?.status && augment.availability.status !== "confirmed_live",
    )
    .sort((a, b) => {
      const rank =
        (STATE_ORDER[a.availability?.status ?? ""] ?? 9) -
        (STATE_ORDER[b.availability?.status ?? ""] ?? 9);
      return rank || a.name.localeCompare(b.name);
    });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const [t, data] = await Promise.all([
    getTranslations({ locale, namespace: "patchNotes" }),
    loadPatchNotes(),
  ]);
  const route = "/patch-notes";
  const title = data?.patch
    ? `${t("patchLabel", { patch: data.patch })} · ${t("title")}`
    : t("title");
  const description = data?.patch
    ? `${t("subtitle")} · ${t("patchLabel", { patch: data.patch })}`
    : t("subtitle");
  return pageMetadata({ locale, path: route, title, description });
}

export default async function PatchNotesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("patchNotes");
  const [data, roster, pbePreview, entities, headliners] = await Promise.all([
    loadPatchNotes(),
    loadAugmentRoster(),
    loadPbePreview(),
    loadPatchEntityIndex(),
    loadHeadliners(),
  ]);
  const removedAugments = notOfferedAugments(roster);
  const route = "/patch-notes";
  const url = localizedUrl(route, locale as Locale);
  const title = data?.patch
    ? `${t("patchLabel", { patch: data.patch })} · ${t("title")}`
    : t("title");
  const description = data?.patch
    ? `${t("subtitle")} · ${t("patchLabel", { patch: data.patch })}`
    : t("subtitle");
  const jsonLd = data
    ? buildPatchNotesJsonLd(data, locale as Locale, {
        url,
        title,
        description,
        breadcrumbLabel: t("title"),
        patchLabel: (patch) => t("patchLabel", { patch }),
      })
    : null;

  const current = data?.patches[0] ?? null;
  const released = current ? formatPatchDate(current.publishedAt || current.released, locale) : "";
  const chrome = current
    ? buildPatchHeroChrome(current, locale, t("patchLabel", { patch: current.version }))
    : null;
  // English pages get Riot's intro in the same fold the other locales use for
  // the untranslated original, so the lead stays one line in every language.
  const riotIntro =
    chrome?.originalArticle ?? (chrome?.intro ? { title: "", intro: chrome.intro } : null);
  const sourceUrl = data?.sourceUrl || current?.sourceUrl;
  const pbeVersion = pbePatchVersion(pbePreview?.source_patch_label);

  return (
    <div className="pb-16 pt-10">
      {jsonLd ? <JsonLd data={jsonLd} /> : null}
      <header className="mb-9 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <div className="bc-kicker">
            {current
              ? released
                ? t("kicker", { patch: current.version, date: released })
                : t("patchLabel", { patch: current.version })
              : t("title")}
          </div>
          <h1 className="bc-h1">{t("title")}</h1>
          <p className="bc-lead mt-4 max-w-[620px]">{t("subtitle")}</p>
          {riotIntro ? (
            <details className="mt-3 max-w-[620px] text-[14px]">
              <summary className="bc-label cursor-pointer text-[12px] hover:text-[var(--color-text-primary)]">
                {t("originalArticleLabel")}
              </summary>
              <div className="mt-2 space-y-2 leading-[1.6] text-[var(--color-text-secondary)]">
                {riotIntro.title ? (
                  <p className="font-medium text-[var(--color-text-primary)]">{riotIntro.title}</p>
                ) : null}
                {riotIntro.intro ? <p>{riotIntro.intro}</p> : null}
              </div>
            </details>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-3">
          {pbeVersion ? (
            <a href="#pbe" className="bc-btn bc-btn-primary">
              {t("pbeJump", { patch: pbeVersion })}
            </a>
          ) : null}
          {sourceUrl ? (
            <a href={sourceUrl} target="_blank" rel="noreferrer" className="bc-btn bc-btn-ghost">
              {t("viewRiotSource")} ↗
            </a>
          ) : null}
        </div>
      </header>
      {data ? (
        <PatchNotesView
          data={data}
          locale={locale}
          removedAugments={removedAugments}
          entities={entities}
          mayhem={
            <>
              {/* Riot's own after-release changes come first: they are the newest news on the patch. */}
              <MidPatchUpdates
                updates={current?.midPatchUpdates}
                entities={entities}
                locale={locale}
                patch={current?.version ?? data.patch}
                sourceUrl={sourceUrl}
              />
              <MayhemLead
                notes={current?.modeNotes?.mayhem}
                locale={locale}
                patch={current?.version ?? data.patch}
                sourceUrl={sourceUrl}
              />
              {headliners ? <HeadlinerStrip file={headliners} locale={locale} /> : null}
              <MayhemAugments
                notes={current?.modeNotes?.mayhem}
                roster={roster}
                entities={entities}
                locale={locale}
                patch={current?.version ?? data.patch}
                sourceUrl={sourceUrl}
              />
              {/* What the statistics saw and Riot's notes did not say. */}
              <PoolShifts
                data={loadPoolShifts()}
                notes={current?.modeNotes?.mayhem}
                roster={roster}
                entities={entities}
                locale={locale}
                patch={current?.version ?? data.patch}
                source={getStatsProvider().name}
              />
              {/* Layout B: the one in-flow break follows the Mayhem answer. */}
              <V3AdSlot slot="v3-patch-notes" />
            </>
          }
          preview={<PbePreview data={pbePreview} locale={locale} entities={entities} />}
        />
      ) : (
        <div className="bc-card p-8 text-center text-[var(--color-text-muted)]">
          {t("noData")}
        </div>
      )}
    </div>
  );
}
