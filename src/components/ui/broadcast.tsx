import { tierBadgeClass } from "@/components/dashboard/tier-style";

/**
 * A change arrow: green ▲ up, red ▼ down, gray – flat, in points. Renders
 * nothing when there is no measured change: missing data never shows as
 * "no change".
 */
export function Delta({ value, className = "", title }: { value: number | null | undefined; className?: string; title?: string }) {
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
      {Math.abs(r).toFixed(1)}
    </span>
  );
}

/** Tier group label ("God Tier / S+" …): Barlow Condensed 800, uppercase, tinted. */
export function TierLabel({ tier, children }: { tier: string; children: React.ReactNode }) {
  return <span className={`tier-label ${tierBadgeClass(tier)}`}>{children}</span>;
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
