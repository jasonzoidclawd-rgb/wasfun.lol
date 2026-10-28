/** "Oct 25" / "10月25日" for an ISO day, in the viewer's language; UTC so the day never shifts. */
export const shortMonthDay = (isoDay: string, locale: string): string =>
  new Date(`${isoDay}T12:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });
