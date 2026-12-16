"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname, Link } from "@/i18n/navigation";
import { PLAN_TAB, isNavActive } from "@/components/ui/nav-config";
import { useSignedIn } from "@/lib/plans/usePlan";
import { useSessionHint } from "@/lib/auth/useSessionHint";
import { DonateFloat } from "@/components/ui/DonateButton";

const TABS = [
  { href: "/", key: "home", match: [] as string[] },
  { href: "/champions", key: "champions", match: ["/champions"] },
  { href: "/plan", key: "plan", match: ["/plan", "/pick", "/plans", PLAN_TAB] },
  // Short label: the full section name overflows a fifth of a phone screen in some languages.
  { href: "/augments", key: "augments", label: "augmentsTab", match: ["/augments", "/tier-list"] },
] as const;

// Routes that don't fit the five-slot tab bar; reachable via the More sheet.
const MORE_LINKS = [
  { href: "/guides", key: "guides" },
  { href: "/patch-notes", key: "patchNotes" },
  { href: "/tools", key: "tools" },
  { href: "/overlay", key: "overlay" },
  { href: "/advisor", key: "advisor" },
  { href: "/account", key: "account" },
  { href: "/feedback", key: "feedback" },
] as const;

/** Phone bottom bar (Broadcast): four sections plus a More sheet, below md. */
export function MobileTabBar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const serverSignedIn = useSignedIn();
  const hint = useSessionHint();
  const signedOut = !hint?.signedIn && serverSignedIn === false;
  // A page that lives in the More sheet lights the More tab, so the bar never shows nothing selected.
  const inMore = MORE_LINKS.some((item) => isNavActive(pathname, [item.href]));
  // Escape closes the sheet, as it does any dialog.
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const isActive = (href: string, match: readonly (string | RegExp)[]) =>
    href === "/" ? pathname === "/" : isNavActive(pathname, match);
  const tabClass = (on: boolean) =>
    `flex flex-col items-center justify-center gap-[7px] font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] ${
      on ? "text-[var(--color-text-primary)] shadow-[inset_0_3px_0_var(--color-neon-primary)]" : "text-[var(--color-text-muted)]"
    }`;
  const dot = (on: boolean) => (
    <span aria-hidden="true" className={`h-1.5 w-1.5 ${on ? "bg-[var(--color-neon-primary)]" : "bg-[#3a3448]"}`} />
  );

  return (
    <>
      <DonateFloat />
      {moreOpen && (
        <>
          <button
            type="button"
            aria-label={t("closeMore")}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-50 bg-[rgba(5,4,9,0.6)] md:hidden"
          />
          <div
            id="mobile-more-sheet"
            role="dialog"
            aria-label={t("more")}
            className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-[51] border-t border-[var(--color-border-hover)] bg-[var(--color-bg-card)] px-4 pb-3 pt-1.5 md:hidden"
          >
            {MORE_LINKS.map((item) => {
              const here = isNavActive(pathname, [item.href]);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={here ? "page" : undefined}
                  onClick={() => setMoreOpen(false)}
                  className="flex h-[54px] items-center justify-between border-b border-[var(--color-border-default)] font-display text-[19px] font-bold uppercase leading-none tracking-[.06em] text-[var(--color-text-primary)]"
                >
                  {/* Signed out, the account row is where you sign in: say so. */}
                  {item.key === "account" && signedOut ? t("signIn") : t(item.key)}
                  {here && <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--color-neon-primary)]" />}
                </Link>
              );
            })}
          </div>
        </>
      )}

      <nav
        aria-label={t("sectionsNav")}
        className="fixed inset-x-0 bottom-0 z-[52] grid grid-cols-5 border-t border-[var(--color-border-default)] bg-[var(--color-bg-primary)] md:hidden"
        style={{ height: "calc(64px + env(safe-area-inset-bottom))", paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {TABS.map((tab) => {
          const on = !moreOpen && isActive(tab.href, tab.match);
          return (
            <Link key={tab.key} href={tab.href} aria-current={on ? "page" : undefined} className={tabClass(on)}>
              {dot(on)}
              {t("label" in tab ? tab.label : tab.key)}
            </Link>
          );
        })}
        <button type="button" aria-expanded={moreOpen} aria-controls="mobile-more-sheet" onClick={() => setMoreOpen((v) => !v)} className={tabClass(moreOpen || inMore)}>
          {dot(moreOpen || inMore)}
          {t("more")}
        </button>
      </nav>
    </>
  );
}
