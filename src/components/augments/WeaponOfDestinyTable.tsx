import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { TooltipText } from "@/components/game/GameTooltip";
import type { TooltipPart } from "@/lib/game-tooltips/data";

export type WodTableRow = {
  id: string;
  name: string;
  icon: string | null;
  href: string | null;
  /** Riot's stat lines with what one upgrade adds. */
  gains: TooltipPart[];
  /** Riot's lines for the stats that do not grow. */
  fixed: TooltipPart[];
  /** An in-game item panel showed these gains (lib PANEL_CHECKED); the rest are computed only. */
  checked: boolean;
};

/** Rows shown before "show all": enough for the items players bind most. */
const FIRST = 12;

function Row({ row, fixedLabel, checkedLabel }: { row: WodTableRow; fixedLabel: string; checkedLabel: string }) {
  const head = (
    <>
      <EntityFrame src={row.icon} name={row.name} grade={null} size={32} decorative />
      <span className="min-w-0 text-[14.5px] font-semibold text-[var(--color-text-primary)]">
        {row.name}
        {row.checked && (
          <span className="ml-2 inline-block border border-[#5ed67a] px-1.5 py-px align-[0.1em] text-[11px] font-semibold uppercase tracking-wide text-[#5ed67a]">
            ✓ {checkedLabel}
          </span>
        )}
      </span>
    </>
  );
  return (
    <li className="grid grid-cols-1 gap-x-4 gap-y-1.5 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-3 py-2.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:items-center">
      {row.href ? (
        <Link href={row.href} prefetch={false} data-track="augment_internal_link" className="flex min-h-11 min-w-0 items-center gap-2.5 hover:underline">
          {head}
        </Link>
      ) : (
        <span className="flex min-h-11 min-w-0 items-center gap-2.5">{head}</span>
      )}
      <div className="min-w-0 text-[14.5px] leading-[1.6] text-[#dcd8e4]">
        <p data-game-text>
          <TooltipText parts={row.gains} />
        </p>
        {row.fixed.length > 0 && (
          <p className="mt-1 text-[12.5px] text-[var(--color-text-muted)]">
            {fixedLabel} <TooltipText parts={row.fixed.map((p) => (typeof p === "string" ? p.replace(/<br\s*\/?>/gi, " · ") : p))} />
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * Weapon of Destiny's upgrade, item by item: what one takedown adds to each
 * item it can bind, in Riot's own stat wording (src/lib/augments/weapon-of-destiny.ts).
 */
export async function WeaponOfDestinyTable({ rows, gold, patch }: { rows: WodTableRow[]; gold: string; patch: string | null }) {
  if (!rows.length) return null;
  const t = await getTranslations("augments");
  const fixedLabel = t("wodFixed");
  const checkedLabel = t("wodChecked");
  const checked = rows.filter((r) => r.checked).length;
  return (
    <section aria-labelledby="augment-wod-items" className="min-w-0" data-track-section="wod-items">
      <h2 id="augment-wod-items" className="bc-h2">
        {t("wodTitle")}
      </h2>
      <p className="mt-3 max-w-[68ch] text-[15px] leading-[1.6] text-[var(--color-text-secondary)]">{t("wodLead", { gold })}</p>
      <p className="mt-2 max-w-[68ch] text-[12.5px] leading-snug text-[var(--color-text-muted)]">
        {patch ? t("wodNote", { patch }) : t("wodNoteNoPatch")} {t("wodBasis", { checked, total: rows.length })}
      </p>
      <ul className="mt-4 flex flex-col gap-1.5">
        {rows.slice(0, FIRST).map((row) => (
          <Row key={row.id} row={row} fixedLabel={fixedLabel} checkedLabel={checkedLabel} />
        ))}
      </ul>
      {rows.length > FIRST && (
        <details className="mt-1.5">
          <summary data-track="augment_wod_items_open" className="bc-label flex min-h-11 cursor-pointer items-center">
            {t("wodShowAll", { count: rows.length })}
          </summary>
          <ul className="flex flex-col gap-1.5">
            {rows.slice(FIRST).map((row) => (
              <Row key={row.id} row={row} fixedLabel={fixedLabel} checkedLabel={checkedLabel} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
