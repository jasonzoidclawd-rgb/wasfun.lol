import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/**
 * Custom localized 404 page inside LocaleLayout.
 * Kept intentionally lightweight with zero ad slots; LocaleLayout's AdRailFrame
 * also withholds ads on unknown routes and unverified detail URLs.
 */
export default async function LocaleNotFound() {
  const t = await getTranslations("notFound");

  return (
    <section className="mx-auto max-w-[760px] pb-[88px] pt-[clamp(48px,8vw,96px)]">
      <div className="bc-card p-[clamp(24px,4vw,40px)]">
        <div className="bc-kicker">404</div>
        <h1 className="mt-3 font-display text-[clamp(36px,5vw,56px)] font-extrabold uppercase leading-[.95] text-[var(--color-text-primary)]">
          {t("title")}
        </h1>
        <p className="mt-4 max-w-[54ch] text-[15.5px] leading-relaxed text-[var(--color-text-secondary)]">
          {t("body")}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/" className="bc-btn bc-btn-primary">
            {t("homeLink")}
          </Link>
          <Link href="/guides" className="bc-btn bc-btn-ghost">
            {t("guidesLink")}
          </Link>
          <Link href="/champions" className="bc-btn bc-btn-ghost">
            {t("championsLink")}
          </Link>
          <Link href="/augments" className="bc-btn bc-btn-ghost">
            {t("augmentsLink")}
          </Link>
        </div>
      </div>
    </section>
  );
}
