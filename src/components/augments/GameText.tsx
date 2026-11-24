import { useTranslations } from "next-intl";
import { useTooltipFormat } from "@/components/game/GameTooltip";
import { hasUnfilledValues, keywordLabels, slotValue, splitGameText } from "@/lib/augments/game-text";
import type { TooltipValue } from "@/lib/game-tooltips/data";

export { hasUnfilledValues };

/**
 * Localized augment effect text. Inline icon markers are dropped, keyword
 * slots become the localized game term, and every value slot CDragon left
 * unresolved (`@Haste@`, `{{SpellName}}`) is drawn as a muted "?" box instead
 * of the raw token, so a translation missing its numbers reads as missing
 * numbers rather than as broken markup. See `src/lib/augments/game-text.ts`.
 * A slot listed in `values` (the augment's `description_values`) prints its
 * number the way the full tooltip does.
 */
export function GameText({ text, values }: { text: string; values?: Readonly<Record<string, TooltipValue>> | null }) {
  const t = useTranslations("gameText");
  const { valueText } = useTooltipFormat();
  return (
    <>
      {splitGameText(text, keywordLabels(t)).map((part, i) => {
        const value = part.kind === "slot" ? slotValue(part.value, values) : null;
        return value ? (
          <span key={i} className="font-semibold">
            {valueText(value)}
          </span>
        ) : part.kind === "slot" ? (
          <span
            key={i}
            aria-label="?"
            className="mx-0.5 inline-flex h-[1.15em] min-w-[1.15em] items-center justify-center border border-dashed border-[var(--color-border-hover)] px-0.5 align-[-0.15em] font-display text-[.8em] font-bold leading-none text-[var(--color-text-muted)]"
          >
            ?
          </span>
        ) : (
          part.value
        );
      })}
    </>
  );
}
