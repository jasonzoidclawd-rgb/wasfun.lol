"use client";

import { useTranslations } from "next-intl";
import { ChangeBadge } from "@/components/ui/broadcast";
import type { AugmentChange } from "@/lib/augments/broadcast-stats";

export function ChangeCard({ c, locale }: { c: AugmentChange; locale: string }) {
  const t = useTranslations("augList");
  const tb = useTranslations("bc");
  const date = c.date
    ? new Date(`${c.date}T12:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : null;
  return (
    <div className="border border-[var(--color-border-hover)] bg-[var(--color-bg-secondary)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--color-border-default)] px-3 py-[9px]">
        <ChangeBadge kind={c.kind}>
          {c.patch} · {tb(`kind.${c.kind}`)}
        </ChangeBadge>
        <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{date ? t("released", { date }) : t("patchN", { patch: c.patch })}</span>
        {c.url && (
          <a href={c.url} target="_blank" rel="noopener noreferrer" className="bc-link ml-auto text-[12.5px]">
            {t("riotNotes")}
          </a>
        )}
      </div>
      {c.lines.length > 0 ? (
        <div data-game-text className="py-2" lang={c.riotText ? "en" : undefined}>
          {c.riotText && locale !== "en" && (
            <p lang={locale} className="px-3 pb-1.5 text-[12px] font-medium text-[var(--color-text-muted)]">{t("riotLinesEnglish")}</p>
          )}
          {c.lines.map((ln, i) => (
            <div key={i}>
              {/* a Riot bullet with no before ⇒ after (a bug fix) is a sentence, not an added line */}
              {c.riotText && !ln.before && ln.after && (
                <p className="px-3 py-[5px] text-[14.5px] font-medium leading-[1.45] text-[var(--color-text-secondary)]">{ln.after}</p>
              )}
              {ln.before && (
                <div className="grid grid-cols-[30px_minmax(0,1fr)] items-baseline bg-[rgba(239,68,68,0.12)] text-[#ffb4b4]">
                  <span className="py-[5px] text-center font-mono text-sm font-bold">−</span>
                  <span className="py-[5px] pr-3 text-[14.5px] font-medium leading-[1.45]">{ln.before}</span>
                </div>
              )}
              {ln.after && !(c.riotText && !ln.before) && (
                <div className="grid grid-cols-[30px_minmax(0,1fr)] items-baseline bg-[rgba(34,197,94,0.12)] text-[#a3ecbd]">
                  <span className="py-[5px] text-center font-mono text-sm font-bold">+</span>
                  <span className="py-[5px] pr-3 text-[14.5px] font-medium leading-[1.45]">{ln.after}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="px-3 py-2.5 text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("noDiffLines")}</p>
      )}
    </div>
  );
}
