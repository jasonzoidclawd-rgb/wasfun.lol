import type { Metadata } from "next";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { pageMetadata } from "@/lib/seo/page-metadata";

const SECTIONS = ["sources", "estimand", "letters", "pick", "patch", "cannot"] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "method" });
  // Not shown anywhere (owner, 2026-10-28): no link, no sitemap entry, and search engines are told to leave it out.
  return { ...pageMetadata({ locale, path: "/method", title: t("title"), description: t("lead") }), robots: { index: false, follow: true } };
}

/** How we rank: the estimand, the data source and its limits, and what a letter means. */
export default async function MethodPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("method");
  const provider = getStatsProvider();
  return (
    <article className="mx-auto max-w-2xl px-4 py-6 leading-relaxed">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="mt-2 text-[var(--color-text-secondary)]">{t("lead")}</p>
      {SECTIONS.map((s) => (
        <section key={s} className="mt-6">
          <h2 className="text-lg font-bold">{t(`${s}_h`)}</h2>
          <p className="mt-2 text-[var(--color-text-secondary)]">{t(s === "sources" ? providerMessageKey("sources_p", provider) : `${s}_p`)}</p>
        </section>
      ))}
      <p className="mt-8 text-xs text-[var(--color-text-muted)]">{t(providerMessageKey("provenance", provider))}</p>
    </article>
  );
}
