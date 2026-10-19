import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { JsonLd } from "@/components/seo/JsonLd";
import { PatchCard } from "@/components/patch-notes/PatchCard";
import { formatPatchDate } from "@/lib/patch-notes/chrome";
import { loadPatchEntityIndex } from "@/lib/patch-notes/load-entity-index";
import { readPatchNotesFile } from "@/lib/data/read-public-file";
import {
  buildPatchDetailStaticParams,
  findPatchByVersion,
  patchDetailRoute,
} from "@/lib/patch-notes/routes";
import {
  buildPatchDetailJsonLd,
  buildPatchDetailMetadataText,
  withLocaleTitle,
} from "@/lib/patch-notes/seo";
import { languageAlternates, localizedUrl } from "@/lib/site";
import type { PatchNotesData } from "@/lib/types";

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().
export const dynamicParams = true;

async function loadPatchNotes(): Promise<PatchNotesData> {
  return readPatchNotesFile<PatchNotesData>();
}

export async function generateStaticParams() {
  try {
    const data = await loadPatchNotes();
    return buildPatchDetailStaticParams(data, PRERENDERED_LOCALES);
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; patch: string }>;
}): Promise<Metadata> {
  const { locale, patch } = await params;
  const [t, data] = await Promise.all([
    getTranslations({ locale, namespace: "patchNotes" }),
    loadPatchNotes(),
  ]);
  const found = findPatchByVersion(data, decodeURIComponent(patch));
  if (!found) notFound();
  const note = withLocaleTitle(found, locale);

  const route = patchDetailRoute(note.version);
  const { title, description } = buildPatchDetailMetadataText(note, {
    pageTitle: t("title"),
    subtitle: t("subtitle"),
    patchLabel: (patchVersion) => t("patchLabel", { patch: patchVersion }),
  });
  const url = localizedUrl(route, locale as Locale);

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: languageAlternates(route),
    },
    openGraph: { title, description, url, locale },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function PatchDetailPage({
  params,
}: {
  params: Promise<{ locale: string; patch: string }>;
}) {
  const { locale, patch } = await params;
  setRequestLocale(locale);
  const [t, data, entities] = await Promise.all([
    getTranslations("patchNotes"),
    loadPatchNotes(),
    loadPatchEntityIndex(),
  ]);
  const found = findPatchByVersion(data, decodeURIComponent(patch));
  if (!found) notFound();
  const note = withLocaleTitle(found, locale);

  const route = patchDetailRoute(note.version);
  const url = localizedUrl(route, locale as Locale);
  const { title, description } = buildPatchDetailMetadataText(note, {
    pageTitle: t("title"),
    subtitle: t("subtitle"),
    patchLabel: (patchVersion) => t("patchLabel", { patch: patchVersion }),
  });
  const jsonLd = buildPatchDetailJsonLd(note, locale as Locale, {
    url,
    title,
    description,
    patchNotesUrl: localizedUrl("/patch-notes", locale as Locale),
    patchNotesLabel: t("title"),
    patchLabel: (patchVersion) => t("patchLabel", { patch: patchVersion }),
  });

  const released = formatPatchDate(note.publishedAt || note.released, locale);

  return (
    <div className="pb-16 pt-10">
      <JsonLd data={jsonLd} />
      <header className="mb-9 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <Link href="/patch-notes" className="bc-kicker hover:text-[var(--color-text-primary)]">
            ← {t("title")}
          </Link>
          <h1 className="bc-h1">{t("patchLabel", { patch: note.version })}</h1>
          <p className="bc-lead mt-4 max-w-[620px]">
            {released ? t("releasedOn", { date: released }) : note.title || t("subtitle")}
            {note.version === data.patch ? ` · ${t("currentBadge")}` : ""}
          </p>
        </div>
        {note.sourceUrl ? (
          <a href={note.sourceUrl} target="_blank" rel="noreferrer" className="bc-btn bc-btn-ghost">
            {t("viewRiotSource")} ↗
          </a>
        ) : null}
      </header>
      <PatchCard patch={note} locale={locale} entities={entities} linkTitle={false} />
    </div>
  );
}
