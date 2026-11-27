import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { localizedUrl } from "@/lib/site";

/**
 * "Something wrong on this page? Tell us" under an augment or champion page:
 * opens the report form set to wrong data, carrying the page's own path. The
 * form adds the language; the server adds the patch the site was on.
 */
export async function ReportLink({ path, locale, className = "" }: { path: string; locale: string; className?: string }) {
  const t = await getTranslations("feedback");
  const from = new URL(localizedUrl(path, locale as Locale)).pathname;
  return (
    <p className={`text-[13.5px] text-[var(--color-text-muted)] ${className}`}>
      <Link
        href={{ pathname: "/feedback", query: { kind: "data", from } }}
        rel="nofollow"
        className="underline decoration-dotted underline-offset-4 hover:text-[var(--color-neon-primary)]"
      >
        {t("reportLink")}
      </Link>
    </p>
  );
}
