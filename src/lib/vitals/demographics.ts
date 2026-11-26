import { addDays, lastCompleteDay } from "./behavior";
import { analyticsConfigured, analyticsRequester } from "./google-analytics";

/**
 * Who the visitors are, from the GA4 Data API, counted in users (browsers that
 * loaded Google Analytics; our own marked browsers are left out, see copy.ownVisitsNote).
 * Age, gender and interests come only with Google signals on, which is the
 * owner's choice (consent and AdSense review); until then they read as a gap.
 */
type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
type Report = { rows?: Row[] };

const SIGNALS_GAP = "GA4 places nobody here: age, gender and interests need Google signals turned on in GA4 (owner's choice), and GA4 then hides groups too small to report";

export const DEMOGRAPHIC_DIMENSIONS = [
  { dimension: "language", label: "Browser language", gap: "GA4 reported no languages in this range" },
  { dimension: "deviceCategory", label: "Device", gap: "GA4 reported no devices in this range" },
  { dimension: "operatingSystem", label: "Operating system", gap: "GA4 reported no operating systems in this range" },
  { dimension: "browser", label: "Browser", gap: "GA4 reported no browsers in this range" },
  { dimension: "newVsReturning", label: "New or returning", gap: "GA4 reported no new or returning users in this range" },
  { dimension: "userAgeBracket", label: "Age", gap: SIGNALS_GAP },
  { dimension: "userGender", label: "Gender", gap: SIGNALS_GAP },
  { dimension: "brandingInterest", label: "Interests", gap: SIGNALS_GAP },
] as const;

export type Demographic = { dimension: string; label: string } & (
  | { status: "ok"; total: number; unknown: number; rows: { key: string; users: number }[] }
  | { status: "gap"; why: string }
  | { status: "unavailable" }
);

const UNPLACED = new Set(["unknown", "(not set)", "(other)", ""]);
const SHOWN = 10;

export function demographicsFrom(reports: (Report | undefined)[]): Demographic[] {
  return DEMOGRAPHIC_DIMENSIONS.map(({ dimension, label, gap }, index) => {
    const report = reports[index];
    if (!report) return { dimension, label, status: "unavailable" };
    let total = 0;
    let unknown = 0;
    const rows: { key: string; users: number }[] = [];
    for (const row of report.rows ?? []) {
      const key = row.dimensionValues?.[0]?.value ?? "";
      const value = row.metricValues?.[0]?.value;
      if (!value || !/^\d+$/.test(value)) continue;
      const users = Number(value);
      total += users;
      if (UNPLACED.has(key)) unknown += users;
      else rows.push({ key, users });
    }
    if (rows.length === 0) return { dimension, label, status: "gap", why: gap };
    rows.sort((a, b) => b.users - a.users || a.key.localeCompare(b.key));
    return { dimension, label, status: "ok", total, unknown, rows: rows.slice(0, SHOWN) };
  });
}

export type DemographicsReading =
  | { status: "not-connected" | "unavailable" }
  | { status: "ok"; start: string; end: string; source: string; items: Demographic[] };

/** Users per value of each dimension, for the selected range through yesterday. */
export async function loadDemographics(days: 7 | 30 | 90): Promise<DemographicsReading> {
  if (!analyticsConfigured()) return { status: "not-connected" };
  try {
    const request = await analyticsRequester();
    const end = lastCompleteDay();
    const start = addDays(end, 1 - days);
    const dateRanges = [{ startDate: start, endDate: end }];
    const one = (name: string) => ({
      dateRanges, dimensions: [{ name }], metrics: [{ name: "activeUsers" }], limit: 50,
      orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
    });
    const names = DEMOGRAPHIC_DIMENSIONS.map((d) => d.dimension);
    // the Data API takes at most five reports per batch
    const batches = await Promise.allSettled([names.slice(0, 5), names.slice(5)].map((group) =>
      request<{ reports: Report[] }>("batchRunReports", { requests: group.map(one) })));
    if (batches.every((b) => b.status === "rejected")) return { status: "unavailable" };
    const reports = batches.flatMap((b, i) => b.status === "fulfilled" ? b.value.reports : Array(i === 0 ? 5 : names.length - 5).fill(undefined));
    return { status: "ok", start, end, source: "GA4 Data API, activeUsers", items: demographicsFrom(reports) };
  } catch {
    return { status: "unavailable" };
  }
}
