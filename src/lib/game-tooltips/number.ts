import { formatDecimal } from "@/lib/i18n/format-decimal";

/**
 * A tooltip number in the page's language: whole numbers bare, others with one
 * or two decimals, at most `max` (a percent shows at most one: the site-wide
 * rendered-HTML rule, no "56.98%").
 */
export function tooltipNumber(value: number, locale: string, max = 2): string {
  const v = Math.round(value * 1e6) / 1e6; // 1.15 × 100 is 114.99999999999999, which printed "115.0"
  let digits = Math.min(Number.isInteger(v) ? 0 : Number.isInteger(Math.round(v * 1000) / 100) ? 1 : 2, max);
  // A number that is not zero never prints as zero (Smolder Q: +0.005% per stack printed "+0.0%").
  while (v !== 0 && digits < 6 && Math.abs(v) < 0.5 / 10 ** digits) digits += 1;
  if (max === 1 && digits === 2) digits = 3; // still never a two-decimal percent
  return formatDecimal(v, digits, locale);
}
