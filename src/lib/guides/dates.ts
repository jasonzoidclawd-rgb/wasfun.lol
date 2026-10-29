/** "October 29, 2026" / "2026年10月29日" for an ISO day, in the page's language; UTC so the day never shifts. */
export const longDate = (isoDay: string, locale: string): string =>
  new Date(`${isoDay}T12:00:00Z`).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
