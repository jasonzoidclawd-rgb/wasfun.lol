import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { GuideEntry } from "@/lib/guides/catalog";
import { longDate } from "@/lib/guides/dates";
import { guideLinkLocale } from "@/lib/guides/link-locale";

/** Guide cards: title, summary, date and patch. Each links to the guide in its own language. */
export async function GuideList({ guides, locale, compact = false }: { guides: readonly GuideEntry[]; locale: string; compact?: boolean }) {
  const t = await getTranslations("guides");
  const tc = await getTranslations("common");
  return (
    <ul className={`grid gap-3 ${compact ? "" : "md:grid-cols-2"}`}>
      {guides.map((guide) => (
        <li key={guide.slug}>
          <Link href={`/guides/${guide.slug}`} locale={guideLinkLocale(guide.locale, locale)} lang={guide.locale === locale ? undefined : guide.locale} className="bc-card bc-card-hover flex h-full flex-col gap-2 px-5 py-4">
            <span className="bc-label">
              {t("published", { date: longDate(guide.published, locale) })} · {tc("patchLabel", { patch: guide.patch })}
            </span>
            <span className="font-display text-[22px] font-extrabold uppercase leading-tight text-[var(--color-text-primary)]">{guide.title}</span>
            {!compact && <span className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{guide.description}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
