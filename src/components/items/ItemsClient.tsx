"use client";

import { useEntityAliases } from "@/lib/aliases/use-aliases";
import { aliasMatches } from "@/lib/aliases/entity-aliases";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { EntityFrame, type FrameGrade } from "@/components/entities/EntityFrame";
import { TierMini } from "@/components/ui/broadcast";
import type { ItemClass } from "@/lib/items/catalog";
import { CLASS_LABEL_KEY, TAG_CHIP, TAG_LABEL_KEY } from "@/components/items/item-labels";

/** One shop row, built on the server from the Mayhem catalog (items/page.tsx). */
export type ItemListRow = {
  ident: string;
  name: string;
  en: string;
  icon: string;
  cost: number;
  cls: ItemClass;
  tag: "exclusive" | "modified" | "quest-reward" | null;
  categories: string[];
  /** Build-rate letter (lib/items/build-rate); only the letter reaches the page. */
  grade: FrameGrade | null;
};

// Internal category ID → translation key in items namespace (for filter chips and meta lines)
export const CATEGORY_LABEL_KEY: Record<string, string> = {
  Damage:            "catDamage",
  SpellDamage:       "catSpellDamage",
  Health:            "catHealth",
  Armor:             "catArmor",
  MagicResist:       "catMagicResist",
  SpellBlock:        "catMagicResist",   // legacy API alias
  AttackSpeed:       "catAttackSpeed",
  Mana:              "catMana",
  LifeSteal:         "catLifeSteal",
  Boots:             "catBoots",
  CriticalStrike:    "catCriticalStrike",
  AbilityHaste:      "catAbilityHaste",
  CooldownReduction: "catAbilityHaste",  // legacy API alias
  HealthRegen:       "catHealthRegen",
  ManaRegen:         "catManaRegen",
  MagicPenetration:  "catMagicPenetration",
  ArmorPenetration:  "catArmorPenetration",
  NonbootsMovement:  "catNonbootsMovement",
  SpellVamp:         "catSpellVamp",
  OnHit:             "catOnHit",
  Active:            "catActive",
  Aura:              "catAura",
  GoldPer:           "catGoldPer",
  Tenacity:          "catTenacity",
  Slow:              "catSlow",
  Vision:            "catVision",
  Stealth:           "catStealth",
};

// Some filters cover several API names (SpellBlock = MagicResist, CooldownReduction = AbilityHaste)
const STAT_FILTERS: Record<string, string[]> = {
  Damage: ["Damage"],
  SpellDamage: ["SpellDamage"],
  AttackSpeed: ["AttackSpeed"],
  CriticalStrike: ["CriticalStrike"],
  AbilityHaste: ["AbilityHaste", "CooldownReduction"],
  Health: ["Health"],
  Armor: ["Armor"],
  MagicResist: ["MagicResist", "SpellBlock"],
  LifeSteal: ["LifeSteal"],
  Mana: ["Mana"],
};

const TABS = ["all", "mayhem", "legendary", "boots", "component", "consumable"] as const;
const SORTS = ["rate", "cost", "name"] as const;
const GRADE_RANK: Record<FrameGrade, number> = { "S+": 0, S: 1, A: 2, B: 3, C: 4 };

export function ItemsClient({ rows, header }: { rows: ItemListRow[]; header: React.ReactNode }) {
  const t = useTranslations("items");
  const tb = useTranslations("bc");
  const locale = useLocale();
  const [tab, setTab] = useState<(typeof TABS)[number]>("all");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("rate");
  const [stat, setStat] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const entityAliases = useEntityAliases(q.trim() !== "");

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length, mayhem: rows.filter((r) => r.tag).length };
    for (const r of rows) c[r.cls] = (c[r.cls] ?? 0) + 1;
    return c;
  }, [rows]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const aliases = stat ? STAT_FILTERS[stat] : null;
    const byName = (a: ItemListRow, b: ItemListRow) => a.name.localeCompare(b.name, locale);
    const rank = (r: ItemListRow) => (r.grade ? GRADE_RANK[r.grade] : 9);
    return rows
      .filter(
        (r) =>
          (tab === "all" || (tab === "mayhem" ? r.tag != null : r.cls === tab)) &&
          (!aliases || r.categories.some((c) => aliases.includes(c))) &&
          (!s || `${r.name} ${r.en}`.toLowerCase().includes(s) || aliasMatches(entityAliases.items[r.ident], s)),
      )
      .sort(
        sort === "name"
          ? byName
          : sort === "cost"
            ? (a, b) => b.cost - a.cost || byName(a, b)
            : (a, b) => rank(a) - rank(b) || b.cost - a.cost || byName(a, b),
      );
  }, [rows, tab, sort, stat, q, locale, entityAliases.items]);

  const tabLabel = (k: (typeof TABS)[number]) =>
    k === "all" ? t("filterAll") : k === "mayhem" ? t("tabMayhem") : k === "consumable" ? t("tabConsumables") : t(CLASS_LABEL_KEY[k]);
  const catLabels = (r: ItemListRow) => [
    ...new Set(r.categories.map((c) => CATEGORY_LABEL_KEY[c]).filter(Boolean).map((k) => t(k))),
  ];
  const chip = (on: boolean) =>
    `h-[30px] border px-2.5 font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] ${
      on
        ? "border-[var(--color-neon-primary)] bg-[var(--color-neon-primary)] text-[#0b0a10]"
        : "border-[var(--color-border-hover)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
    }`;
  const grid = "grid-cols-[30px_minmax(0,1fr)_58px_44px] gap-x-2.5 md:grid-cols-[40px_minmax(0,1fr)_110px_110px] md:gap-x-4";

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 pb-6 pt-[clamp(32px,5vw,52px)]">
        <div>{header}</div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="bc-input w-[260px] max-w-full"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-[var(--color-border-default)]">
        <div className="flex flex-wrap gap-x-6" role="group" aria-label={t("allItems")}>
          {TABS.map((k) => (
            <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className="bc-tab">
              {tabLabel(k)} {counts[k] ?? 0}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 py-1.5">
          <span className="mr-1.5 font-display text-[13px] font-bold uppercase tracking-[.1em] text-[var(--color-text-muted)]">{t("sort")}</span>
          {SORTS.map((k) => (
            <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)} className={chip(sort === k)}>
              {k === "rate" ? t("sortRate") : k === "cost" ? t("cost") : t("sortName")}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 pt-4" role="group" aria-label={t("statFilter")}>
        <button type="button" aria-pressed={stat == null} onClick={() => setStat(null)} className={chip(stat == null)}>
          {t("statAll")}
        </button>
        {Object.keys(STAT_FILTERS).map((k) => (
          <button key={k} type="button" aria-pressed={stat === k} onClick={() => setStat(stat === k ? null : k)} className={chip(stat === k)}>
            {t(CATEGORY_LABEL_KEY[k])}
          </button>
        ))}
      </div>

      <section className="pb-[72px] pt-4">
        <div className="pb-3.5 pt-2">
          <span className="font-display text-[13px] font-semibold uppercase leading-[1.3] tracking-[.1em] text-[var(--color-text-muted)]">
            {t("itemCount", { count: list.length })}
          </span>
        </div>

        <div className={`sticky top-[60px] z-[5] grid items-end border-b border-[var(--color-border-hover)] bg-[var(--color-bg-primary)] pb-[9px] pt-2.5 ${grid}`}>
          <span />
          <span className="bc-label">{t("colItem")}</span>
          <span className="bc-label text-right">{t("cost")}</span>
          <span className="bc-label text-center" title={t("buildRateNote")}>
            <span className="md:hidden">{t("colRateShort")}</span>
            <span className="hidden md:inline">{t("sortRate")}</span>
          </span>
        </div>

        {list.length === 0 && <p className="py-10 text-base text-[var(--color-text-muted)]">{t("noResults")}</p>}

        {list.map((r) => {
          const label = r.grade ? tb("buildRateGrade", { grade: r.grade }) : undefined;
          const cls = t(CLASS_LABEL_KEY[r.cls]);
          const meta = [cls, ...catLabels(r).filter((c) => c !== cls).slice(0, 3)].join(" · ");
          return (
            <Link
              key={r.ident}
              href={`/items/${r.ident}`}
              className={`grid min-h-[60px] items-center border-b border-[var(--color-border-row)] py-2 hover:bg-[var(--color-bg-card)] ${grid}`}
            >
              <span className="md:hidden">
                <EntityFrame src={r.icon} name={r.name} grade={r.grade} label={label} size={30} decorative />
              </span>
              <span className="hidden md:block">
                <EntityFrame src={r.icon} name={r.name} grade={r.grade} label={label} size={40} decorative />
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="bc-name">{r.name}</span>
                  {r.tag && (
                    <span className={`border px-1.5 py-0.5 font-display text-[11px] font-bold uppercase leading-none tracking-[.08em] ${TAG_CHIP[r.tag]}`}>
                      {t(TAG_LABEL_KEY[r.tag])}
                    </span>
                  )}
                </span>
                <span className="mt-[3px] block truncate text-[12.5px] font-medium leading-[1.25] text-[var(--color-text-muted)]">{meta}</span>
              </span>
              <span className="text-right font-display text-[19px] font-bold leading-none text-[#f5c451] tabular">
                {r.cost > 0 ? r.cost.toLocaleString(locale) : "—"}
                {r.cost > 0 && <span className="ml-0.5 hidden text-[13px] text-[var(--color-text-muted)] md:inline">{t("goldUnit")}</span>}
              </span>
              <span className="text-center" title={label ?? t("noBuildRate")}>
                {r.grade ? (
                  <>
                    <span className="sr-only">{label}</span>
                    <span aria-hidden="true"><TierMini tier={r.grade} /></span>
                  </>
                ) : (
                  <span className="text-[var(--color-text-muted)]">
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t("noBuildRate")}</span>
                  </span>
                )}
              </span>
            </Link>
          );
        })}
      </section>
    </>
  );
}
