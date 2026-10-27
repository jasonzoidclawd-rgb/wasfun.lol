"use client";

import { useEntityAliases } from "@/lib/aliases/use-aliases";
import { aliasMatches } from "@/lib/aliases/entity-aliases";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { useChampionPlanMeter } from "@/lib/champion-plans/useMeter";

export type PickerChampion = { slug: string; name: string; en: string; icon: string; tier?: string | null };

/** Plan picker: today's opened plans, a filter, and every champion as a tile. */
export function PlanPicker({ champions }: { champions: PickerChampion[] }) {
  const t = useTranslations("planMeter");
  const tb = useTranslations("bc");
  const locale = useLocale();
  const m = useChampionPlanMeter();
  const [q, setQ] = useState("");
  const aliases = useEntityAliases(q.trim() !== "");
  const bySlug = useMemo(() => new Map(champions.map((c) => [c.slug, c])), [champions]);
  const tiles = useMemo(() => {
    const s = q.trim().toLowerCase();
    return champions.filter((c) => !s || `${c.name} ${c.en}`.toLowerCase().includes(s) || aliasMatches(aliases.champions[c.slug], s)).sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [champions, q, locale, aliases.champions]);
  const gradeLabel = (tier?: string | null) => {
    const grade = frameGrade(tier);
    return grade ? tb("tierGrade", { grade }) : undefined;
  };
  const opened = m.opened.map((s) => bySlug.get(s)).filter((c): c is PickerChampion => !!c);

  const status = !m.viewer || m.left === null ? "" : m.viewer === "member" ? t("member") : t("counter", { left: m.left, limit: m.limit ?? 0 });

  return (
    <section className="pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <div className="bc-kicker min-h-[14px]">{status}</div>
      <h1 className="bc-h1">{t("pickerTitle")}</h1>
      <p className="mt-3.5 max-w-[600px] text-base leading-normal text-[var(--color-text-secondary)]">{t("pickerLead")}</p>
      {opened.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <span className="mr-1 font-display text-[13px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">{t("openedToday")}</span>
          {opened.map((c) => (
            <Link
              key={c.slug}
              href={`/champions/${c.slug}/plan`}
              className="flex h-9 items-center gap-2 border border-[oklch(0.74_0.19_295_/_0.5)] bg-[var(--color-bg-card)] pl-1 pr-3 text-sm font-semibold text-[var(--color-text-primary)]"
            >
              <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} size={28} decorative />
              {c.name}
            </Link>
          ))}
        </div>
      )}
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("filterChamps")}
        aria-label={t("filterChamps")}
        className="bc-input mt-7 block h-11 w-[320px] max-w-full"
      />
      <div className="mt-[18px] grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(86px,1fr))]">
        {tiles.map((c) => (
          <Link
            key={c.slug}
            href={`/champions/${c.slug}/plan`}
            className={`flex flex-col items-center gap-[7px] border bg-[var(--color-bg-secondary)] px-1 py-2.5 hover:border-[var(--color-neon-primary)] hover:bg-[var(--color-bg-card)] ${
              m.opened.includes(c.slug) ? "border-[oklch(0.74_0.19_295_/_0.55)]" : "border-[var(--color-border-row)]"
            }`}
          >
            <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} label={gradeLabel(c.tier)} size={52} />
            <span className="max-w-[78px] truncate font-display text-[13px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">{c.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
