"use client";

import { useTranslations } from "next-intl";
import { donateHref } from "@/lib/donate/config";

/** A bowl of noodles: the joke is that the dev is starving. */
export function NoodleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 11h18a9 9 0 0 1-18 0Z" />
      <path d="M8 11c0-3 1-5 1-7M12 11c0-3 1-5 1-7M16 11c0-2 .5-3.5 1-5" />
      <path d="M9 21h6" />
    </svg>
  );
}

/**
 * The header's Donate button, on every page from 1280 px up. Hidden
 * unless the owner turned the donate flag on and set an allowed link. The
 * label shows only from 1440 px: narrower, the icon alone keeps the header on
 * the rows it already uses in every language (measured at 1024 and 1280 px).
 */
export function DonateButton() {
  const t = useTranslations("nav");
  const href = donateHref();
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={t("donateHint")}
      aria-label={`${t("donate")}: ${t("donateHint")}`}
      data-donate=""
      className="hidden h-9 items-center gap-2 border border-[var(--color-rarity-gold)] px-2 font-display text-[15px] font-bold uppercase leading-none tracking-[.07em] text-[var(--color-rarity-gold)] transition-colors hover:bg-[var(--color-rarity-gold)] hover:text-[#0b0a10] xl:flex min-[1440px]:px-3"
    >
      <NoodleIcon />
      <span className="hidden min-[1440px]:inline">{t("donate")}</span>
    </a>
  );
}

/**
 * Below 1280 px the header has no room left (360 px phones, and zh-TW / ko at
 * 1024 px), so the button floats in the bottom corner on every page: just
 * above the phone tab bar, or 16 px off the edge on tablets. The More sheet's
 * backdrop covers it while the sheet is open.
 */
export function DonateFloat() {
  const t = useTranslations("nav");
  const href = donateHref();
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={t("donateHint")}
      aria-label={`${t("donate")}: ${t("donateHint")}`}
      data-donate-float=""
      className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] right-3 z-[49] flex h-11 w-11 items-center justify-center border border-[var(--color-rarity-gold)] bg-[rgba(11,10,16,0.92)] text-[var(--color-rarity-gold)] shadow-[0_6px_18px_rgba(0,0,0,0.5)] hover:bg-[var(--color-rarity-gold)] hover:text-[#0b0a10] active:bg-[var(--color-rarity-gold)] active:text-[#0b0a10] md:bottom-4 md:right-4 xl:hidden"
    >
      <NoodleIcon size={20} />
    </a>
  );
}
