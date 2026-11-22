import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { HeadlinerBackdrop, LOGO_CLEARANCE } from "@/components/headliners/HeadlinerBackdrop";
import { headlinerArt } from "@/lib/headliner-art";
import { Link } from "@/i18n/navigation";
import { getGuide } from "@/lib/guides/catalog";
import { headlinerText, loadHeadliners, localizeHeadliners } from "@/lib/headliners";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "headliners" });
  return pageMetadata({ locale, path: "/headliners", title: t("metaTitle"), description: t("metaDescription") });
}

/** Headliners: each band's rule as Riot words it. Reference only; no grade depends on it. */
export default async function HeadlinersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const file = await loadHeadliners();
  if (!file) notFound();
  const t = await getTranslations("headliners");
  const bands = localizeHeadliners(file, locale);
  const intro = headlinerText(file.intro, locale);
  // the release that brought Headliners: its new and removed augments, in this language
  const release = getGuide("aram-mayhem-4-0", locale);
  return (
    <section className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <h1 className="bc-h1 mt-0">{t("title")}</h1>
      <p className="mt-2 text-[13px] text-[var(--color-text-muted)]">{file.channel === "pbe" ? t("previewNote") : t("liveNote")}</p>
      {intro && <p className="mt-4 max-w-[720px] text-[16px] leading-normal text-[var(--color-text-secondary)]">{intro}</p>}
      <p className="mt-3 max-w-[720px] text-[14px] leading-normal text-[var(--color-text-secondary)]">{t("statsNote")}</p>
      <ul className="mt-7 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))]">
        {bands.map((band) => (
          <li key={band.id} id={band.id} className="bc-card relative isolate overflow-hidden p-6">
            <span className="absolute inset-x-0 top-0 -z-10 h-[140px]">
              <HeadlinerBackdrop bandId={band.id} scrim="banner" />
            </span>
            <h2 className={`font-display flex min-h-[64px] items-end text-[28px] font-extrabold uppercase leading-none text-[var(--color-text-primary)] [text-shadow:0_1px_3px_rgb(0_0_0/0.9)] ${headlinerArt(band.id)?.logo ? LOGO_CLEARANCE : ""}`}>{band.title}</h2>
            <p className="mt-3 text-[15.5px] font-semibold leading-normal text-[var(--color-text-primary)]">{band.rule}</p>
            {band.details && band.details !== band.rule && (
              <p className="mt-2 text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{band.details}</p>
            )}
            {band.trackRewards.length > 0 && (
              <>
                <h3 className="mt-4 text-xs font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">{t("trackHeading")}</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[14px] text-[var(--color-text-secondary)]">
                  {band.trackRewards.map((reward) => (
                    <li key={reward}>{reward}</li>
                  ))}
                </ul>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[12px] leading-snug text-[var(--color-text-muted)]">{t("source")}</p>
      {release && (
        <p className="mt-4 text-[14px]">
          <Link href={`/guides/${release.slug}`} className="bc-link">
            {release.title} →
          </Link>
        </p>
      )}
      <p className="mt-2 text-[13px]">
        <Link href="/pick" className="bc-link">
          {t("openPick")}
        </Link>
      </p>
    </section>
  );
}
