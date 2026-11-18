import { formatDecimal } from "@/lib/i18n/format-decimal";

/**
 * A provider count as shown beside its rate: "323", "8.3k", "17k", "1.5M".
 * One decimal below ten of a unit, none above; a value that would round to
 * 1000k moves up to M, so a count never reads as four-digit k.
 */
export function compactCount(n: number, locale: string): string {
  if (n < 1000) return String(n);
  const unit = n < 999_500 ? { v: n / 1000, s: "k" } : { v: n / 1_000_000, s: "M" };
  return `${formatDecimal(unit.v, unit.v < 9.95 ? 1 : 0, locale)}${unit.s}`;
}
