import { useLocale, useTranslations } from "next-intl";
import { LetterChip } from "@/components/grades/LetterChip";
import type { AugmentTagMeta } from "@/lib/augments/tag-meta";
import { formatDecimal } from "@/lib/i18n/format-decimal";

/**
 * The metadata line of an augment mention: its letter across all champions,
 * then "WR x%" and "PR y%" as the source publishes them (the pick-rate unit is
 * unconfirmed, so the label stays the source's own and the title says so).
 *
 * `meta === undefined` means statistics are off (kill switch): nothing renders,
 * so every tag empties with the pages. `meta === null` means the augment has no
 * games in the feed: the line says so instead of showing a blank.
 */
export function AugmentMeta({
  meta,
  size = "sm",
  className = "",
}: {
  meta: AugmentTagMeta | null | undefined;
  size?: "sm" | "md";
  className?: string;
}) {
  const locale = useLocale();
  const t = useTranslations("augTag");
  const tp = useTranslations("pick");
  if (meta === undefined) return null;
  const text = size === "sm" ? "text-[12.5px]" : "text-[13.5px]";
  if (meta === null || (meta.wr == null && meta.pr == null && !meta.letter)) {
    return (
      <span className={`block ${text} font-medium leading-[1.3] text-[var(--color-text-muted)] ${className}`} data-aug-meta="none">
        {t("noStats")}
      </span>
    );
  }
  return (
    <span className={`flex items-center gap-x-1.5 ${text} font-medium leading-none text-[var(--color-text-secondary)] ${className}`} title={t("scope")} data-aug-meta="stats">
      {meta.letter && (
        <LetterChip
          letter={meta.letter}
          thin={meta.outlined}
          size={size === "sm" ? "sm" : "md"}
          label={tp(meta.outlined ? "gradeLabelThin" : "gradeLabel", { letter: meta.letter })}
        />
      )}
      {meta.wr != null && <span className="tabular">{t("wr", { value: formatDecimal(meta.wr, 1, locale) })}</span>}
      {meta.wr != null && meta.pr != null && <span aria-hidden="true" className="text-[var(--color-text-muted)]">·</span>}
      {meta.pr != null && <span className="tabular text-[var(--color-text-muted)]">{t("pr", { value: formatDecimal(meta.pr, 1, locale) })}</span>}
    </span>
  );
}
