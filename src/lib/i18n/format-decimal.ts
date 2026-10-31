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
