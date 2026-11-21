import { readFile } from "node:fs/promises";
import { JWT } from "google-auth-library";
import type { Metric, ReportRow } from "./reports";

type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
type GoogleReport = { rows?: Row[]; rowCount?: number };
type Credentials = { client_email: string; private_key: string };

let client: JWT | undefined;

function metric(row: Row | undefined, index = 0): number | null {
  const value = row?.metricValues?.[index]?.value;
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

function reportDay(value: string) {
  return /^\d{8}$/.test(value) ? value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") : null;
}

export async function loadGoogleAnalytics(days: 7 | 30 | 90) {
  const property = process.env.WASFUN_GA_PROPERTY_ID?.trim();
  const keyFile = process.env.WASFUN_GA_CREDENTIALS_FILE?.trim();
  if (!property || !/^\d+$/.test(property) || !keyFile) return { status: "not-connected" } as const;

  try {
    if (!client) {
      const credentials: Credentials = JSON.parse(await readFile(keyFile, "utf8"));
      client = new JWT({
        email: credentials.client_email,
        key: credentials.private_key,
        scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
      });
    }
    const url = `https://analyticsdata.googleapis.com/v1beta/properties/${property}`;
    const signal = AbortSignal.timeout(6500);
    const request = <T>(method: string, data: object) =>
      client!.request<T>({ url: url + ":" + method, method: "POST", data, signal, timeout: 6500, retry: false })
        .then(response => response.data);
    const historicalRange = [{ startDate: `${days}daysAgo`, endDate: "yesterday" }];
    const [live, history] = await Promise.allSettled([
      request<GoogleReport>("runRealtimeReport", { metrics: [{ name: "activeUsers" }] }),
      request<{ reports: GoogleReport[] }>("batchRunReports", { requests: [
        { dateRanges: historicalRange, dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }] },
        { dateRanges: historicalRange, dimensions: [{ name: "sessionSource" }], metrics: [{ name: "sessions" }],
          orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 8 },
      ] }),
    ]);
    if (live.status === "rejected" && history.status === "rejected") return { status: "unavailable" } as const;

    const sessions: Metric[] = [];
    const sources: ReportRow[] = [];
    if (history.status === "fulfilled") {
      const [byDate, bySource] = history.value.reports;
      for (const row of byDate?.rows ?? []) {
        const day = reportDay(row.dimensionValues?.[0]?.value ?? "");
        const value = metric(row);
        if (day && value !== null) sessions.push({ day, value });
      }
      sessions.sort((a, b) => a.day.localeCompare(b.day));
      for (const row of bySource?.rows ?? []) {
        const label = row.dimensionValues?.[0]?.value;
        const value = metric(row);
        if (label && value !== null) sources.push({ label, value });
      }
    }
    return { status: "ok", activeUsers: live.status === "fulfilled" ? metric(live.value.rows?.[0]) ?? 0 : null,
      historyAvailable: history.status === "fulfilled", sessions, sources } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}
