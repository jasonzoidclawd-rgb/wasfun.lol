import { useLocale } from "next-intl";
import { tierBadgeClass } from "@/components/dashboard/tier-style";
import { formatDecimal } from "@/lib/i18n/format-decimal";

/**
 * A change arrow: green ▲ up, red ▼ down, gray – flat, in points. Renders
 * nothing when there is no measured change: missing data never shows as
 * "no change".
 */
export function Delta({ value, className = "", title }: { value: number | null | undefined; className?: string; title?: string }) {
  const locale = useLocale();
  if (value == null || !Number.isFinite(value)) return null;
  const r = Math.round(value * 10) / 10;
  const dir = Math.abs(r) < 0.1 ? "flat" : r > 0 ? "up" : "down";
  const glyph = dir === "flat" ? "–" : dir === "up" ? "▲" : "▼";
  return (
    <span className={`bc-delta ${dir} ${className}`} title={title}>
      <span className="g" aria-hidden="true">
        {glyph}
      </span>
      {/* flat reads as a bare 0.0: the rendered-HTML lint forbids "±" in page text */}
      {dir !== "flat" && <span className="sr-only">{dir === "up" ? "+" : "−"}</span>}
      {formatDecimal(Math.abs(r), 1, locale)}
    </span>
  );
}

/**
 * Head of a change column. The change is measured against the previous data
 * update, which is not always a day back, so the head says Δ and the tooltip
 * (and screen readers) name the date. Empty when nothing was comparable.
 */
export function DeltaHead({ title }: { title?: string | null }) {
  if (!title) return <span />;
  return (
    <span title={title}>
      <span aria-hidden="true">Δ</span>
      <span className="sr-only">{title}</span>
    </span>
  );
}

/** Tier group label ("God Tier / S+" …): Barlow Condensed 800, uppercase, tinted. */
export function TierLabel({ tier, children }: { tier: string; children: React.ReactNode }) {
  return <span className={`tier-label ${tierBadgeClass(tier)}`}>{children}</span>;
}

/**
 * A patch-change badge ("26.21 Balance"): Oswald like the tier badges, tinted
 * by what changed (balance violet, hotfix orange, bug fix and update gray).
 * The augment list row and its change card wear the same one.
 */
export function ChangeBadge({ kind, children }: { kind: string; children: React.ReactNode }) {
  return <span className={`chg-badge chg-${["balance", "hotfix", "bugfix"].includes(kind) ? kind : "update"}`}>{children}</span>;
}

/** Mini tier badge ("S+"). */
export function TierMini({ tier }: { tier: string }) {
  return <span className={`tier-mini ${tierBadgeClass(tier)}`}>{tier}</span>;
}

/** Freshness line: green dot + text. */
export function FreshLine({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-start gap-2 text-[13px] font-medium leading-[1.4] text-[var(--color-text-secondary)]">
      <span aria-hidden="true" className="mt-[5px] h-[7px] w-[7px] flex-none rounded-full bg-[var(--color-wr-high)]" />
      <span>{children}</span>
    </span>
  );
}
