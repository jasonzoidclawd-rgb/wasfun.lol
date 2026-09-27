"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import {
  buildPatchNoteSearchItems,
  type PatchNoteSearchItem,
} from "@/lib/patch-notes/search";
import type { PatchNotesData } from "@/lib/types";
import { tierBadgeClass } from "@/components/dashboard/tier-style";

type Champ = LocalizedNameRecord & { slug: string; icon?: string; tier?: string; win_rate?: number | null; rank?: number };
type Aug = LocalizedNameRecord & { slug: string; icon?: string };
type Corpus = { champs: Champ[]; augs: Aug[]; notes: PatchNoteSearchItem[] };

/**
 * Header search (Broadcast): an inline field with a results dropdown of
 * champions (win rate and tier), augments and patch notes. ⌘K / Ctrl K
 * focuses it from anywhere; Enter opens the first result. On phones the
 * field sits under the header, toggled by the search button.
 */
export function CmdKSearch() {
  const t = useTranslations("dashboard");
  const tNav = useTranslations("nav");
  const tPatch = useTranslations("patchNotes");
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [corpus, setCorpus] = useState<Corpus | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Lazy-load the search corpus the first time the field is used.
  useEffect(() => {
    if (!open || corpus) return;
    Promise.all([
      fetch("/data/champions.json").then((r) => r.json()),
      fetch("/data/augments.json").then((r) => r.json()),
      fetch("/data/patch-notes.json")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([champData, augData, patchData]) => {
      setCorpus({
        champs: champData.champions as Champ[],
        augs: (augData.augments as (Aug & { availability?: { status?: string } })[]).filter(
          (a) => !a.availability?.status || a.availability.status === "confirmed_live",
        ),
        notes: buildPatchNoteSearchItems(patchData as PatchNotesData | null, locale, {
          patchLabel: (patch) => tPatch("patchLabel", { patch }),
        }),
      });
    });
  }, [open, corpus, locale, tPatch]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setMobileOpen(true);
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onDown);
    };
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !corpus) return null;
    const hit = (r: LocalizedNameRecord) =>
      `${localizedName(r, locale)} ${r.name}`.toLowerCase().includes(q);
    const starts = (r: LocalizedNameRecord) => (localizedName(r, locale).toLowerCase().startsWith(q) ? 0 : 1);
    const champs = corpus.champs
      .filter(hit)
      .sort((a, b) => starts(a) - starts(b) || (a.rank ?? 999) - (b.rank ?? 999))
      .slice(0, 6);
    const augs = corpus.augs.filter(hit).slice(0, 4);
    const notes = corpus.notes
      .filter((n) => (n.searchText ?? localizedName(n, locale)).toLowerCase().includes(q))
      .slice(0, 3);
    return { champs, augs, notes };
  }, [query, corpus, locale]);

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    setMobileOpen(false);
    router.push(href);
  };

  const onEnter = () => {
    if (!results) return;
    if (results.champs[0]) go(`/champions/${results.champs[0].slug}`);
    else if (results.augs[0]) go(`/augments/${results.augs[0].slug}`);
    else if (results.notes[0]?.href) go(results.notes[0].href);
  };

  const empty = results && !results.champs.length && !results.augs.length && !results.notes.length;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMobileOpen((v) => !v);
          setOpen(true);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        aria-label={t("searchTriggerLabel")}
        aria-expanded={mobileOpen}
        className="ml-auto flex h-9 w-9 items-center justify-center border border-[var(--color-border-hover)] md:hidden"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none">
          <path d="M8.5 14.5a6 6 0 1 1 4.24-1.76L17 17" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
        </svg>
      </button>

      <div
        ref={boxRef}
        data-search
        className={`${mobileOpen ? "block" : "hidden"} relative order-last w-full basis-full pb-3 md:order-none md:block md:w-auto md:max-w-[360px] md:flex-[1_1_220px] md:basis-auto md:pb-0`}
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEnter();
          }}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchTriggerLabel")}
          autoComplete="off"
          className="bc-input h-[38px] w-full pr-12"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 top-[11px] border border-[var(--color-border-hover)] px-[5px] py-[3px] font-mono text-[10.5px] font-semibold leading-none text-[var(--color-text-muted)]"
        >
          ⌘K
        </span>

        {open && results && (
          <div className="absolute inset-x-0 top-[44px] z-40 border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] py-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.55)]">
            {results.champs.length > 0 && (
              <>
                <div className="bc-label px-3.5 pb-1.5 pt-2">{tNav("champions")}</div>
                {results.champs.map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    onClick={() => go(`/champions/${c.slug}`)}
                    className="flex w-full items-center gap-3 px-3.5 py-[7px] text-left hover:bg-[var(--color-bg-card-hover)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.icon} alt="" width={30} height={30} className="h-[30px] w-[30px] bg-[#1f1b2a]" loading="lazy" />
                    <span className="bc-name flex-1 text-[17px]">{localizedName(c, locale)}</span>
                    {c.win_rate != null && (
                      <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{c.win_rate.toFixed(1)}% WR</span>
                    )}
                    {c.tier && <span className={`tier-mini ${tierBadgeClass(c.tier)}`}>{c.tier}</span>}
                  </button>
                ))}
              </>
            )}
            {results.augs.length > 0 && (
              <>
                <div className="bc-label px-3.5 pb-1.5 pt-2.5">{tNav("augments")}</div>
                {results.augs.map((a) => (
                  <button
                    key={a.slug}
                    type="button"
                    onClick={() => go(`/augments/${a.slug}`)}
                    className="flex w-full items-center gap-3 px-3.5 py-[7px] text-left hover:bg-[var(--color-bg-card-hover)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.icon} alt="" width={28} height={28} className="h-7 w-7 rounded-md bg-black object-cover grayscale" loading="lazy" />
                    <span className="flex-1 text-[15px] font-semibold text-[var(--color-text-primary)]">{localizedName(a, locale)}</span>
                  </button>
                ))}
              </>
            )}
            {results.notes.length > 0 && (
              <>
                <div className="bc-label px-3.5 pb-1.5 pt-2.5">{t("searchKindPatchNote")}</div>
                {results.notes.map((n, i) => (
                  <button
                    key={`${n.href}-${i}`}
                    type="button"
                    onClick={() => n.href && go(n.href)}
                    className="block w-full px-3.5 py-[7px] text-left hover:bg-[var(--color-bg-card-hover)]"
                  >
                    <span className="block truncate text-[15px] font-semibold text-[var(--color-text-primary)]">{localizedName(n, locale)}</span>
                    {n.snippet && <span className="mt-0.5 block truncate text-xs text-[var(--color-text-muted)]">{n.snippet}</span>}
                  </button>
                ))}
              </>
            )}
            {empty && (
              <div className="px-3.5 py-3 text-[14.5px] text-[var(--color-text-muted)]">{t("searchNoResults", { query })}</div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
