import { getTranslations } from "next-intl/server";
import { GuideList } from "@/components/guides/GuideList";
import { guidesMentioning } from "@/lib/guides/catalog";

/** Guides in this language that name the champion or augment; nothing when there are none. */
export async function RelatedGuides({ about, slug, locale, className = "" }: { about: "augment" | "champion"; slug: string; locale: string; className?: string }) {
  const guides = guidesMentioning(about, slug, locale).slice(0, 3);
  if (!guides.length) return null;
  const t = await getTranslations("guides");
  return (
    <section aria-labelledby="related-guides" className={className}>
      <h2 id="related-guides" className="bc-h2 mb-4">{t("related")}</h2>
      <GuideList guides={guides} locale={locale} compact />
    </section>
  );
}
