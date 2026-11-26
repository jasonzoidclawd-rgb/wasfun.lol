"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { donateHref } from "@/lib/donate/config";
import { MummySprite } from "@/components/ui/MummySprite";

/** "ko-fi.com" from the tip-jar link, shown so the visitor knows where the link leaves to. */
function hostOf(href: string): string {
  return new URL(href).hostname.replace(/^www\./, "");
}

/**
 * The header's Donate button, on every page from 1280 px up. Hidden
 * unless the owner turned the donate flag on and set an allowed link. The
 * label shows only from 1440 px: narrower, the mascot alone keeps the header on
 * the rows it already uses in every language (measured at 1024 and 1280 px).
 * Hover or keyboard focus opens a speech bubble with the joke; the bubble is
 * part of the link, so it costs no script and a click anywhere on it leaves
 * for the tip jar.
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
      aria-label={`${t("donate")}: ${t("donateHint")}`}
      data-donate=""
      className="mascot-host group relative hidden h-9 items-center gap-2 font-display text-[15px] font-bold uppercase leading-none tracking-[.07em] text-[var(--color-rarity-gold)] outline-offset-4 hover:text-[var(--color-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-rarity-gold)] xl:flex"
    >
      <MummySprite />
      <span className="hidden whitespace-nowrap border-b-2 border-[var(--color-rarity-gold)] pb-1 pt-1.5 min-[1440px]:inline">{t("donate")}</span>
      <span
        aria-hidden="true"
        data-donate-bubble=""
        className="invisible absolute left-[22px] top-full z-40 w-[264px] -translate-x-1/2 pt-3 font-[family-name:var(--font-body)] normal-case tracking-normal opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100 motion-reduce:transition-none"
      >
        <span className="relative block border border-[var(--color-rarity-gold)] bg-[var(--color-bg-card)] p-3.5 text-left shadow-[0_10px_28px_rgba(0,0,0,0.6)]">
          <span className="absolute -top-[5px] left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-l border-t border-[var(--color-rarity-gold)] bg-[var(--color-bg-card)]" />
          <span className="block text-[15px] font-semibold leading-[1.45] text-[var(--color-text-primary)]">{t("donateHint")}</span>
          <span className="mt-1.5 block text-[13px] font-normal leading-[1.5] text-[var(--color-text-muted)]">{t("donateNote")}</span>
          <span className="mt-2.5 block text-[12px] font-semibold leading-none text-[var(--color-rarity-gold)]">{hostOf(href)} ↗</span>
        </span>
      </span>
    </a>
  );
}

/**
 * Below 1280 px the header has no room left (360 px phones, and zh-TW / ko at
 * 1024 px), so the mascot itself sits in the bottom corner on every page: on
 * the top edge of the phone tab bar, or 16 px off the corner on tablets.
 * There is no label down here, so a tap first opens a speech bubble with the
 * joke and a clear link; a stray thumb never leaves the site. Escape, a tap
 * elsewhere, "maybe later" or moving to another page closes it. The More
 * sheet's backdrop covers the mascot while the sheet is open.
 */
export function DonateFloat() {
  const t = useTranslations("nav");
  const href = donateHref();
  const pathname = usePathname();
  // Open on one page only: moving to another page closes the bubble without an effect.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const root = useRef<HTMLDivElement>(null);
  const mascot = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenAt(null);
      mascot.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenAt(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  if (!href) return null;
  return (
    <div
      ref={root}
      data-donate-float=""
      data-happy={open ? "" : undefined}
      className="mascot-host pointer-events-none fixed bottom-[calc(64px+env(safe-area-inset-bottom))] right-2 z-[49] flex flex-col items-end md:bottom-4 md:right-4 xl:hidden"
    >
      {open && (
        <div
          id="donate-bubble"
          data-donate-bubble=""
          className="donate-bubble pointer-events-auto relative mb-2.5 w-[min(296px,calc(100vw-24px))] border border-[var(--color-rarity-gold)] bg-[var(--color-bg-card)] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.6)]"
        >
          <span aria-hidden="true" className="absolute -bottom-[5px] right-[35px] h-2 w-2 rotate-45 border-b border-r border-[var(--color-rarity-gold)] bg-[var(--color-bg-card)]" />
          <p className="text-[16px] font-semibold leading-[1.45] text-[var(--color-text-primary)]">{t("donateHint")}</p>
          <p className="mt-1.5 text-[13px] leading-[1.5] text-[var(--color-text-muted)]">{t("donateNote")}</p>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpenAt(null)}
            className="mt-3.5 flex h-11 items-center justify-center gap-2 whitespace-nowrap bg-[var(--color-rarity-gold)] px-3 font-display text-[16px] font-bold uppercase leading-none tracking-[.07em] text-[#0b0a10] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--color-text-primary)] active:brightness-90"
          >
            {t("donateCta")}
            <span aria-hidden="true">↗</span>
          </a>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[12px] text-[var(--color-text-muted)]">{hostOf(href)}</span>
            <button
              type="button"
              onClick={() => setOpenAt(null)}
              className="-mr-2 h-9 whitespace-nowrap px-2 text-[13px] font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-rarity-gold)]"
            >
              {t("donateLater")}
            </button>
          </div>
        </div>
      )}
      <button
        ref={mascot}
        type="button"
        aria-expanded={open}
        aria-controls="donate-bubble"
        aria-label={`${t("donate")}: ${t("donateHint")}`}
        onClick={() => setOpenAt(open ? null : pathname)}
        className="mascot-sticker pointer-events-auto block px-2 pt-3 -outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--color-rarity-gold)]"
      >
        <MummySprite />
      </button>
    </div>
  );
}
