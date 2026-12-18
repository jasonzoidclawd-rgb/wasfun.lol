import { readFile } from "node:fs/promises";
import { JWT } from "google-auth-library";
import type { Metric, ReportRow } from "./reports";

type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
type GoogleReport = { rows?: Row[]; rowCount?: number };
type Credentials = { client_email: string; private_key: string };

type Market = { code: string; name: string; sessions: number; engaged: number | null };

let client: JWT | undefined;

function metric(row: Row | undefined, index = 0): number | null {
  const value = row?.metricValues?.[index]?.value;
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

function reportDay(value: string) {
  return /^\d{8}$/.test(value) ? value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") : null;
}

function breakdown(report: GoogleReport | undefined, dimension = 0): ReportRow[] {
  return (report?.rows ?? []).flatMap(row => {
    const label = row.dimensionValues?.[dimension]?.value;
    const value = metric(row);
    return label && value !== null ? [{ label, value }] : [];
  });
}

export type AnalyticsRequest = <T>(method: string, data: object) => Promise<T>;

/** The GA4 property id and the service account key file are both set on the server. */
export function analyticsConfigured(): boolean {
  const property = process.env.WASFUN_GA_PROPERTY_ID?.trim();
  return Boolean(property && /^\d+$/.test(property) && process.env.WASFUN_GA_CREDENTIALS_FILE?.trim());
}

/** A Data API caller for the configured property; each call times out after 6.5 s. */
export async function analyticsRequester(): Promise<AnalyticsRequest> {
  const property = process.env.WASFUN_GA_PROPERTY_ID!.trim();
  if (!client) {
    const credentials: Credentials = JSON.parse(await readFile(process.env.WASFUN_GA_CREDENTIALS_FILE!.trim(), "utf8"));
    client = new JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
    });
  }
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${property}`;
  return <T>(method: string, data: object) =>
    client!.request<T>({ url: url + ":" + method, method: "POST", data, signal: AbortSignal.timeout(6500), timeout: 6500, retry: false })
      .then(response => response.data);
}

export async function loadGoogleAnalyticsRealtime() {
  if (!analyticsConfigured()) return { status: "not-connected" } as const;
  try {
    const request = await analyticsRequester();
    const live = await request<GoogleReport>("runRealtimeReport", { metrics: [{ name: "activeUsers" }] });
    return { status: "ok", activeUsers: metric(live.rows?.[0]) ?? 0 } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}

export async function loadGoogleAnalyticsHistorical(days: 7 | 30 | 90, country?: string) {
  if (!analyticsConfigured()) return { status: "not-connected" } as const;
  try {
    const request = await analyticsRequester();
    const historicalRange = [{ startDate: `${days}daysAgo`, endDate: "yesterday" }];
    const report = (dimensions: string[], metrics: string[], limit?: number) => ({
      dateRanges: historicalRange,
      dimensions: dimensions.map(name => ({ name })),
      metrics: metrics.map(name => ({ name })),
      ...(limit ? { limit, orderBys: [{ metric: { metricName: metrics[0] }, desc: true }] } : {}),
    });
    const batch = (requests: object[]) => request<{ reports: GoogleReport[] }>("batchRunReports", { requests });
    const validCountry = country && /^[A-Z]{2}$/.test(country) ? country : undefined;
    const byMarket = (dimensions: string[]) => ({
      ...report(dimensions, ["sessions"], 8),
      dimensionFilter: { filter: { fieldName: "countryId", stringFilter: { matchType: "EXACT", value: validCountry } } },
    });
    const [history, geography, marketDetail] = await Promise.allSettled([
      batch([
        report(["date"], ["sessions"]),
        report(["sessionSourceMedium"], ["sessions"], 8),
        report(["landingPage"], ["sessions"], 8),
        report(["deviceCategory"], ["sessions"], 8),
      ]),
      batch([
        report([], ["sessions", "engagedSessions"]),
        report(["countryId", "country"], ["sessions", "engagedSessions"], 30),
      ]),
      validCountry ? batch([
        byMarket(["region"]),
        byMarket(["sessionSourceMedium"]),
        byMarket(["landingPage"]),
      ]) : Promise.resolve(null),
    ]);
    if (history.status === "rejected" && geography.status === "rejected") return { status: "unavailable" } as const;

    const historical = history.status === "fulfilled" ? history.value.reports : [];
    const sessions: Metric[] = breakdown(historical[0]).flatMap(({ label, value }) => {
      const day = reportDay(label);
      return day ? [{ day, value }] : [];
    }).sort((a, b) => a.day.localeCompare(b.day));
    const geoReports = geography.status === "fulfilled" ? geography.value.reports : [];
    const markets: Market[] = (geoReports[1]?.rows ?? []).flatMap(row => {
      const code = row.dimensionValues?.[0]?.value;
      const name = row.dimensionValues?.[1]?.value;
      const sessions = metric(row);
      return code && name && sessions !== null ? [{ code, name, sessions, engaged: metric(row, 1) }] : [];
    });
    const detail = marketDetail.status === "fulfilled" ? marketDetail.value?.reports : undefined;
    return {
      status: "ok",
      historyAvailable: history.status === "fulfilled",
      geographyAvailable: geography.status === "fulfilled",
      sessionTotal: metric(geoReports[0]?.rows?.[0], 0),
      engagedTotal: metric(geoReports[0]?.rows?.[0], 1),
      sessions,
      sources: breakdown(historical[1]),
      landingPages: breakdown(historical[2]),
      devices: breakdown(historical[3]),
      markets,
      marketDetail: detail ? { regions: breakdown(detail[0]), sources: breakdown(detail[1]), landingPages: breakdown(detail[2]) } : null,
    } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}

export function combineGoogleAnalytics(
  realtime: Awaited<ReturnType<typeof loadGoogleAnalyticsRealtime>>,
  historical: Awaited<ReturnType<typeof loadGoogleAnalyticsHistorical>>,
) {
  if (realtime.status === "not-connected" && historical.status === "not-connected") {
    return { status: "not-connected" } as const;
  }
  if (realtime.status !== "ok" && historical.status !== "ok") {
    return { status: "unavailable" } as const;
  }
  return {
    status: "ok",
    activeUsers: realtime.status === "ok" ? realtime.activeUsers : null,
    historyAvailable: historical.status === "ok" ? historical.historyAvailable : false,
    geographyAvailable: historical.status === "ok" ? historical.geographyAvailable : false,
    sessionTotal: historical.status === "ok" ? historical.sessionTotal : null,
    engagedTotal: historical.status === "ok" ? historical.engagedTotal : null,
    sessions: historical.status === "ok" ? historical.sessions : [],
    sources: historical.status === "ok" ? historical.sources : [],
    landingPages: historical.status === "ok" ? historical.landingPages : [],
    devices: historical.status === "ok" ? historical.devices : [],
    markets: historical.status === "ok" ? historical.markets : [],
    marketDetail: historical.status === "ok" ? historical.marketDetail : null,
  } as const;
}

export async function loadGoogleAnalytics(days: 7 | 30 | 90, country?: string) {
  if (!analyticsConfigured()) return { status: "not-connected" } as const;
  const [realtime, historical] = await Promise.all([
    loadGoogleAnalyticsRealtime(),
    loadGoogleAnalyticsHistorical(days, country),
  ]);
  return combineGoogleAnalytics(realtime, historical);
}
