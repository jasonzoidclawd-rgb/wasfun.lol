"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { useRouter } from "@/i18n/navigation";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import {
  buildPatchNoteSearchItems,
  type PatchNoteSearchItem,
} from "@/lib/patch-notes/search";
import type { PatchNotesData } from "@/lib/types";
import { tierBadgeClass } from "@/components/dashboard/tier-style";
import { isConfirmedLive } from "@/lib/augments/availability";
import { searchMatches, type AliasFile } from "@/lib/aliases/entity-aliases";
import { fetchAliases } from "@/lib/aliases/use-aliases";
import { formatDecimal } from "@/lib/i18n/format-decimal";

type Champ = LocalizedNameRecord & { slug: string; icon?: string; tier?: string; win_rate?: number | null; rank?: number };
type Aug = LocalizedNameRecord & { slug: string; icon?: string; rarity?: string };
type Corpus = { champs: Champ[]; augs: Aug[]; notes: PatchNoteSearchItem[]; aliases: AliasFile };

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
  const tb = useTranslations("bc");
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [corpus, setCorpus] = useState<Corpus | null>(null);
  // index of the highlighted option in the flat result list, -1 for none
  const [active, setActive] = useState(-1);
  // a failed load retries the next time the field is focused
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Lazy-load the search corpus the first time the field is used.
  useEffect(() => {
    if (!open || corpus || failed) return;
    Promise.all([
      fetch("/data/champions.json").then((r) => r.json()),
      fetch("/data/augments.json").then((r) => r.json()),
      fetch("/data/patch-notes.json")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetchAliases(locale),
    ]).then(([champData, augData, patchData, aliases]) => {
      setCorpus({
        champs: champData.champions as Champ[],
        augs: (augData.augments as (Aug & { availability?: { status?: string } })[]).filter(isConfirmedLive),
        notes: buildPatchNoteSearchItems(patchData as PatchNotesData | null, locale, {
          patchLabel: (patch) => tPatch("patchLabel", { patch }),
          sectionLabel: (id) => (tPatch.has(`sections.${id}`) ? tPatch(`sections.${id}` as "sections.augments") : undefined),
        }),
        aliases,
      });
    }).catch(() => setFailed(true));
  }, [open, corpus, failed, locale, tPatch]);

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
        setActive(-1);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
        setActive(-1);
      }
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
    // A champion or augment also answers to its other names in this language (TF, 亞索).
    const hit = (kind: "champions" | "augments") => (r: LocalizedNameRecord & { slug: string }) =>
      searchMatches(q, [localizedName(r, locale), r.name], corpus.aliases[kind][r.slug]);
    const starts = (r: LocalizedNameRecord) => (localizedName(r, locale).toLowerCase().startsWith(q) ? 0 : 1);
    const champs = corpus.champs
      .filter(hit("champions"))
      .sort((a, b) => starts(a) - starts(b) || (a.rank ?? 999) - (b.rank ?? 999))
      .slice(0, 6);
    const augs = corpus.augs.filter(hit("augments")).slice(0, 4);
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

  // Flat option list in display order, for arrow-key navigation.
  const hrefs = results
    ? [
        ...results.champs.map((c) => `/champions/${c.slug}`),
        ...results.augs.map((a) => `/augments/${a.slug}`),
        ...results.notes.map((n) => n.href ?? ""),
      ]
    : [];
  const optionId = (i: number) => `header-search-opt-${i}`;
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!hrefs.length) return;
      e.preventDefault();
      setOpen(true);
      setActive((i) => (e.key === "ArrowDown" ? (i + 1) % hrefs.length : (i <= 0 ? hrefs.length : i) - 1));
    } else if (e.key === "Enter") {
      // Enter opens the highlighted option, else the first result; with the list closed it just reopens it.
      if (!open) return setOpen(true);
      const href = hrefs[active >= 0 ? active : 0];
      if (href) go(href);
    }
  };
  const optionClass = (i: number, extra = "") =>
    `${extra} w-full cursor-pointer px-3.5 py-[7px] text-left hover:bg-[var(--color-bg-card-hover)] ${
      i === active ? "bg-[var(--color-bg-card-hover)] outline outline-1 -outline-offset-1 outline-[var(--color-neon-primary)]" : ""
    }`;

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
        className="order-1 flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--color-border-hover)] md:hidden"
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
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => {
            setFailed(false);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchTriggerLabel")}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={!!(open && results)}
          aria-controls="header-search-results"
          aria-activedescendant={open && active >= 0 && active < hrefs.length ? optionId(active) : undefined}
          autoComplete="off"
          className="bc-input h-[38px] w-full pr-12"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 top-[11px] border border-[var(--color-border-hover)] px-[5px] py-[3px] font-mono text-[10.5px] font-semibold leading-none text-[var(--color-text-muted)]"
        >
          ⌘K
        </span>

        {open && (results || failed) && (
          <div id="header-search-results" role="listbox" aria-label={t("searchTriggerLabel")} className="absolute inset-x-0 top-[44px] z-40 border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] py-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.55)]">
            {results && results.champs.length > 0 && (
              <>
                <div role="presentation" className="bc-label px-3.5 pb-1.5 pt-2">{tNav("champions")}</div>
                {results.champs.map((c, i) => (
                  <div
                    key={c.slug}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => go(`/champions/${c.slug}`)}
                    className={optionClass(i, "flex items-center gap-3")}
                  >
                    <EntityFrame src={c.icon} name={localizedName(c, locale)} grade={frameGrade(c.tier)} size={30} decorative />
                    <span className="bc-name flex-1 text-[17px]">{localizedName(c, locale)}</span>
                    {c.win_rate != null && (
                      <span className="text-[13px] font-medium text-[var(--color-text-secondary)]">{formatDecimal(c.win_rate, 1, locale)}% WR</span>
                    )}
                    {c.tier && <span className={`tier-mini ${tierBadgeClass(c.tier)}`}>{c.tier}</span>}
                  </div>
                ))}
              </>
            )}
            {results && results.augs.length > 0 && (
              <>
                <div role="presentation" className="bc-label px-3.5 pb-1.5 pt-2.5">{tNav("augments")}</div>
                {results.augs.map((a, j) => (
                  <div
                    key={a.slug}
                    id={optionId(results.champs.length + j)}
                    role="option"
                    aria-selected={results.champs.length + j === active}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => go(`/augments/${a.slug}`)}
                    className={optionClass(results.champs.length + j, "flex items-center gap-3")}
                  >
                    <AugmentIcon
                      src={a.icon}
                      name={localizedName(a, locale)}
                      rarity={a.rarity ?? "silver"}
                      label={a.rarity === "prismatic" || a.rarity === "gold" || a.rarity === "silver" ? tb(`rarity.${a.rarity}`) : ""}
                      size={28}
                    />
                    <span className="flex-1 text-[15px] font-semibold text-[var(--color-text-primary)]">{localizedName(a, locale)}</span>
                  </div>
                ))}
              </>
            )}
            {results && results.notes.length > 0 && (
              <>
                <div role="presentation" className="bc-label px-3.5 pb-1.5 pt-2.5">{t("searchKindPatchNote")}</div>
                {results.notes.map((n, k) => {
                  const i = results.champs.length + results.augs.length + k;
                  return (
                  <div
                    key={`${n.href}-${k}`}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => n.href && go(n.href)}
                    className={optionClass(i, "block")}
                  >
                    <span className="block truncate text-[15px] font-semibold text-[var(--color-text-primary)]">{localizedName(n, locale)}</span>
                    {n.snippet && <span className="mt-0.5 block truncate text-xs text-[var(--color-text-muted)]">{n.snippet}</span>}
                  </div>
                  );
                })}
              </>
            )}
            {failed && <div className="px-3.5 py-3 text-[14.5px] text-[var(--color-text-muted)]">{t("searchFailed")}</div>}
            {empty && !failed && (
              <div className="px-3.5 py-3 text-[14.5px] text-[var(--color-text-muted)]">{t("searchNoResults", { query })}</div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
