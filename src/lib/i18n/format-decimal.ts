/**
 * A fixed-decimal number in the reader's language: 52.3 in English, 52,3 in
 * German, French, Polish… `toFixed` always wrote a point, so /de pages showed
 * "52.3%" next to game counts like "12.345" that read as decimals.
 * No grouping: these are rates and stats, never counts.
 */
const cache = new Map<string, Intl.NumberFormat>();

export function formatDecimal(value: number, digits: number, locale: string): string {
  const key = `${locale}|${digits}`;
  let format = cache.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
    cache.set(key, format);
  }
  return format.format(value);
}

/** Up to `maxDigits` decimals, none padded (3 → "3", 0.35 → "0,35" in German): game values, not rates. */
export function formatUpTo(value: number, maxDigits: number, locale: string): string {
  const key = `${locale}|0-${maxDigits}`;
  let format = cache.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: maxDigits, useGrouping: false });
    cache.set(key, format);
  }
  return format.format(value);
}
