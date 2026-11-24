"use client";

import type { MouseEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_LABELS } from "@/components/ui/nav-config";
import { track } from "@/lib/analytics";
import { languageLinks, type LanguageLink } from "@/lib/i18n/language-links";

/**
 * This page in every language, as real links in the server HTML. The navbar's
 * language menu is buttons that exist only while it is open, so these are the
 * only <a> from one language to another: what a crawler follows, and what
 * passes a page's standing on to its translations.
 */
export function FooterLanguages() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  // The href is the page's real URL; a click switches language the way the menu
  // does, which also records the choice (a bare English URL would otherwise
  // bounce a returning reader back to the language they had picked before).
  const switchTo = (link: LanguageLink) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    track("locale_switch", { from: locale, to: link.locale, section: "footer" });
    router.replace(`${link.path}${window.location.search}${window.location.hash}`, { locale: link.locale });
  };

  return (
    <nav
      aria-label={t("language")}
      className="mx-auto mt-8 flex max-w-[1400px] flex-wrap items-baseline gap-x-4 gap-y-2 border-t border-[var(--color-border-default)] pt-5"
    >
      <h2 className="font-display text-[13px] font-bold uppercase leading-none tracking-[.12em] text-[var(--color-text-muted)]">{t("language")}</h2>
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {languageLinks(pathname).map((link) => (
          <li key={link.locale} className="text-[14.5px] font-medium leading-[1.2]">
            {link.locale === locale ? (
              <span aria-current="true" lang={link.locale} className="text-[var(--color-text-primary)]">
                {LOCALE_LABELS[link.locale].label}
              </span>
            ) : (
              <a
                href={link.href}
                hrefLang={link.locale}
                lang={link.locale}
                onClick={switchTo(link)}
                className="text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)]"
              >
                {LOCALE_LABELS[link.locale].label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
