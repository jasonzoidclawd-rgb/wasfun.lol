import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { NO_BOOTS, type BuildItemInfo } from "@/lib/champions/champion-builds";
import { compactCount } from "@/lib/stats/compact-count";
import { useLocale } from "next-intl";
import { formatDecimal } from "@/lib/i18n/format-decimal";

/** Pieces shared by the item build sections (Plan tab, Pick screen). */

export const k = compactCount;
function Pct({ v }: { v: number }) {
  const locale = useLocale();
  return (
    <>
      {formatDecimal(v, 1, locale)}
      <span className="text-[0.6em] text-[var(--color-text-muted)]">%</span>
    </>
  );
}
export const pct = (v: number) => <Pct v={v} />;
export const SUB = "font-display text-[11px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]";

/** An item's display name; "No boots" for the provider's id "0"; the bare id when the catalog lacks it. */
export const itemName = (items: Record<string, BuildItemInfo>, id: string, noBoots: string) =>
  id === NO_BOOTS ? noBoots : (items[id]?.name ?? `#${id}`);

/** Item art in a plain chrome frame; "No boots" is a dashed empty tile. */
export function BuildItemIcon({ id, items, name, size }: { id: string; items: Record<string, BuildItemInfo>; name: string; size: number }) {
  return id === NO_BOOTS ? (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center border border-dashed border-[var(--color-border-hover)] text-[var(--color-text-muted)]"
      style={{ width: size, height: size }}
    >
      —
    </span>
  ) : (
    <EntityFrame src={items[id]?.icon} name={name} grade={null} size={size} decorative />
  );
}

/** The item's page when the catalog has one, else plain text. */
export function BuildItemLink({
  id,
  items,
  className = "",
  children,
}: {
  id: string;
  items: Record<string, BuildItemInfo>;
  className?: string;
  children: React.ReactNode;
}) {
  const href = id === NO_BOOTS ? null : items[id]?.href;
  return href ? (
    <Link href={href} className={`hover:underline ${className}`}>
      {children}
    </Link>
  ) : (
    <span className={className}>{children}</span>
  );
}

/** The "most played" tag (最多人出). */
export function MostBuiltTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block whitespace-nowrap border border-[var(--color-border-hover)] px-1.5 py-0.5 font-display text-[10px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">
      {children}
    </span>
  );
}

/** A build family toggle. */
export const familyChip = (active: boolean, compact = false) =>
  `${compact ? "h-8 px-2.5 text-[12px]" : "h-9 px-3 text-[13px]"} border font-display font-bold uppercase leading-none tracking-[.06em] transition-colors ${
    active
      ? "border-[var(--color-neon-primary)] text-[var(--color-text-primary)]"
      : "border-[var(--color-border-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
  }`;
