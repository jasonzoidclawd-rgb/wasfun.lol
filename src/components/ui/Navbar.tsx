"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useRouter, usePathname, Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { CmdKSearch } from "@/components/dashboard/CmdKSearch";
import { PlanCounter } from "@/components/champion-plans/PlanCounter";
import { DonateButton } from "@/components/ui/DonateButton";
import { LOCALE_LABELS, Logo, NAV_ITEMS, isNavActive } from "@/components/ui/nav-config";
import { useSignedIn } from "@/lib/plans/usePlan";
import { useSessionHint } from "@/lib/auth/useSessionHint";
import { track } from "@/lib/analytics";
import { languageSwitchPath } from "@/lib/i18n/language-links";

export function Navbar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  // Same answer the plan counter already asked for: no extra request.
  const serverSignedIn = useSignedIn();
  // The session cookie answers at once and survives a slow server lookup; the
  // server's answer still decides membership. No auth cookie at all is signed out at once,
  // and a definite "signed out" from the server beats a stale cookie (a revoked session).
  const hint = useSessionHint();
  const signedIn = serverSignedIn === false ? false : hint?.signedIn || serverSignedIn === true ? true : hint ? false : null;
  const onAccount = isNavActive(pathname, ["/account"]);

  return (
    <header className="sticky top-0 z-30 flex min-h-[60px] flex-wrap items-center gap-x-2 min-[400px]:gap-x-3 md:gap-x-6 border-b border-[var(--color-border-default)] bg-[rgba(11,10,16,0.96)] px-[clamp(16px,3vw,28px)] backdrop-blur-[10px]">
      {/* Phones get a smaller wordmark so the logo, account, language and search share one row. */}
      <Link href="/" aria-label="wasfun.lol" className="flex h-[60px] items-center text-[21px] min-[400px]:text-[25px]">
        <Logo size="1em" />
      </Link>

      <nav aria-label={t("mainNav")} className="hidden gap-[22px] self-stretch md:flex">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(pathname, item.match);
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center font-display text-base font-bold uppercase leading-none tracking-[.07em] transition-colors ${
                active
                  ? "text-[var(--color-text-primary)] shadow-[inset_0_-3px_0_var(--color-neon-primary)]"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              {t(item.key)}
            </Link>
          );
        })}
      </nav>

      <CmdKSearch />

      <div className="ml-auto flex h-[60px] items-center gap-2 md:gap-4">
        <DonateButton />
        <PlanCounter />
        <LanguageMenu />
        {signedIn ? (
          // Signed in: the account badge (the name's first letter) on every width, so it is plain at a glance.
          <Link
            href="/account"
            aria-label={t("account")}
            aria-current={onAccount ? "page" : undefined}
            className={`flex h-full items-center gap-2 font-display text-[15px] font-bold uppercase leading-none tracking-[.07em] text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)] ${
              onAccount ? "shadow-[inset_0_-3px_0_var(--color-neon-primary)]" : ""
            }`}
          >
            <span
              aria-hidden="true"
              data-signed-in=""
              className="flex h-8 w-8 items-center justify-center bg-[var(--color-neon-primary)] text-[15px] tracking-normal text-[#0b0a10]"
            >
              {hint?.initial ?? "✓"}
            </span>
            <span className="hidden md:inline">{t("account")}</span>
          </Link>
        ) : signedIn === false ? (
          // Signed out: one way in, on every width; signing in comes back to this page. Phones get
          // the same purple square the signed-in badge uses, with a person in it: a word does not
          // fit beside the logo, plan counter, language and search in every language at 360 px.
          <Link
            href={onAccount ? "/account" : { pathname: "/account", query: { next: pathname } }}
            aria-label={t("signIn")}
            aria-current={onAccount ? "page" : undefined}
            className="flex h-full items-center"
          >
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center bg-[var(--color-neon-primary)] text-[#0b0a10] md:hidden">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <circle cx="12" cy="8" r="4" />
                <path d="M4.5 21c.8-4 3.8-6.5 7.5-6.5s6.7 2.5 7.5 6.5" />
              </svg>
            </span>
            <span className="bc-btn bc-btn-primary hidden h-9 px-4 text-[15px] md:inline-flex">{t("signIn")}</span>
          </Link>
        ) : (
          <Link
            href="/account"
            aria-current={onAccount ? "page" : undefined}
            className="hidden h-full items-center font-display text-[15px] font-bold uppercase leading-none tracking-[.07em] text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)] md:flex"
          >
            {t("account")}
          </Link>
        )}
      </div>
    </header>
  );
}

function LanguageMenu() {
  const t = useTranslations("nav");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="language-list"
        aria-label={t("language")}
        className={`flex h-9 items-center gap-[7px] border bg-transparent px-2.5 font-display text-sm font-bold leading-none tracking-[.06em] text-[var(--color-text-primary)] hover:border-[var(--color-neon-primary)] max-md:gap-1.5 max-md:px-2 ${
          open ? "border-[var(--color-neon-primary)]" : "border-[var(--color-border-hover)]"
        }`}
      >
        {LOCALE_LABELS[locale].short}
        {/* The caret gives way on the narrowest phones so 日本語 / 한국어 keep the header on one row. */}
        <span aria-hidden="true" className="h-0 w-0 border-x-4 border-t-[5px] border-x-transparent border-t-[var(--color-text-muted)] max-[399px]:hidden" />
      </button>
      {open && (
        <div id="language-list" className="absolute right-0 top-11 z-[45] max-h-[min(75vh,600px)] w-[230px] overflow-y-auto border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] py-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.55)]">
          <div className="bc-label px-3.5 py-2">{t("language")}</div>
          {routing.locales.map((loc) => (
            <button
              key={loc}
              type="button"
              aria-current={loc === locale ? "true" : undefined}
              lang={loc}
              onClick={() => {
                setOpen(false);
                if (loc !== locale) track("locale_switch", { from: locale, to: loc, section: "nav" });
                // keep ?checkout=success, #get and the like across the switch; a guide goes to
                // the guide list, as the footer links do (not every guide is in every language)
                router.replace(`${languageSwitchPath(pathname)}${window.location.search}${window.location.hash}`, { locale: loc });
              }}
              className={`flex h-10 w-full items-center justify-between gap-4 px-3.5 text-left text-[15px] font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-card-hover)] ${
                loc === locale ? "bg-[var(--color-bg-card-hover)]" : ""
              }`}
            >
              <span>{LOCALE_LABELS[loc].label}</span>
              <span className="text-[13px] font-bold text-[var(--color-neon-primary)]">{loc === locale ? "✓" : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
