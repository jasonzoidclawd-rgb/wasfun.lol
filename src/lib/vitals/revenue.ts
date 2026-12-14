import Stripe from "stripe";
import { adsensePublisherId } from "@/lib/ads/adsense";
import { paddleApiBase, paddleConfig } from "@/lib/billing/paddle";

type Days = 7 | 30 | 90;
export type RevenueReading =
  | { status: "ok"; value: string }
  | { status: "not-connected" | "unavailable" };
/** AdSense also says how many ad requests were made, matched and shown; a count missing from the report is left out. */
type AdsenseReading = RevenueReading | { status: "ok"; value: string; usd?: number; adRequests?: number; matchedAdRequests?: number; impressions?: number };
const ADSENSE_COUNTS = { AD_REQUESTS: "adRequests", MATCHED_AD_REQUESTS: "matchedAdRequests", IMPRESSIONS: "impressions" } as const;

const notConnected = { status: "not-connected" } as const;
const unavailable = { status: "unavailable" } as const;
type SiteState = "REQUIRES_REVIEW" | "GETTING_READY" | "READY" | "NEEDS_ATTENTION";
type SiteReading = typeof unavailable | typeof notConnected | { status: "ok"; state: SiteState; checkedAt: string };
type AdsenseReport = { adsense: AdsenseReading; adsenseSite: SiteReading };
const noReport = { adsense: unavailable, adsenseSite: unavailable };
const dayMs = 86_400_000;

function money(amount: number, currency: string): string {
  return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code" }).format(amount);
}

async function adsenseReport(days: Days, now: number): Promise<AdsenseReport> {
  const publisher = adsensePublisherId(process.env.NEXT_PUBLIC_ADSENSE_CLIENT);
  const credentials = process.env.WASFUN_ADSENSE_OAUTH_JSON;
  if (!publisher || !credentials) return { adsense: notConnected, adsenseSite: notConnected };

  // AdSense requires an authorized publisher. A Search Console service account
  // and the public ad tag cannot read an AdSense report.
  const { client_id, client_secret, refresh_token } = JSON.parse(credentials);
  if (![client_id, client_secret, refresh_token].every((v) => typeof v === "string" && v.length > 0)) return noReport;
  const signal = AbortSignal.timeout(6_000);
  const token = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", signal,
    body: new URLSearchParams({ grant_type: "refresh_token", client_id, client_secret, refresh_token }),
  });
  if (!token.ok) return noReport;
  const { access_token } = await token.json();
  if (typeof access_token !== "string" || !access_token) return noReport;

  const read = (path: string) => fetch(`https://adsense.googleapis.com/v2/accounts/${publisher}/${path}`, {
    headers: { Authorization: `Bearer ${access_token}` }, cache: "no-store", signal,
  });
  const [adsense, adsenseSite] = await Promise.all([
    adsenseEarnings(days, now, read).catch(() => unavailable),
    siteState(read).catch(() => unavailable),
  ]);
  return { adsense, adsenseSite };
}

type ReadAdsense = (path: string) => Promise<Response>;

// sites.list has no domain filter. Keep only the exact site's review state.
// The API does not supply the review reason, decision date or ads.txt status.
async function siteState(read: ReadAdsense): Promise<SiteReading> {
  const query = new URLSearchParams({ fields: "sites(domain,state),nextPageToken" });
  for (let page = 0; page < 4; page++) {
    const response = await read(`sites?${query}`);
    if (!response.ok) return unavailable;
    const { sites, nextPageToken } = await response.json();
    const match = sites?.find((site: { domain?: string }) => site?.domain === "wasfun.lol");
    if (match) {
      const state = match.state;
      if (state === "READY" || state === "GETTING_READY" || state === "REQUIRES_REVIEW" || state === "NEEDS_ATTENTION") {
        return { status: "ok", state, checkedAt: new Date().toISOString() };
      }
      return unavailable;
    }
    if (typeof nextPageToken !== "string" || !nextPageToken) break;
    query.set("pageToken", nextPageToken);
  }
  return unavailable;
}

async function adsenseEarnings(days: Days, now: number, read: ReadAdsense): Promise<AdsenseReading> {
  // Requests, matched requests and impressions tell zero earnings apart from
  // no ad asked for (a slot never pushed) and from ads asked for but unfilled.
  const query = new URLSearchParams([
    ...["ESTIMATED_EARNINGS", ...Object.keys(ADSENSE_COUNTS)].map((metric) => ["metrics", metric]),
    ["filters", "OWNED_SITE_DOMAIN_NAME==wasfun.lol"], ["currencyCode", "USD"], ["reportingTimeZone", "GOOGLE_TIME_ZONE"],
  ]);
  // GOOGLE_TIME_ZONE is America/Los_Angeles. Use calendar arithmetic across
  // daylight-saving transitions so the last N report dates include today.
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(now));
  const end = Date.parse(today + "T00:00:00Z");
  for (const [prefix, at] of [["startDate", end - (days - 1) * dayMs], ["endDate", end]] as const) {
    const date = new Date(at);
    query.set(prefix + ".year", String(date.getUTCFullYear()));
    query.set(prefix + ".month", String(date.getUTCMonth() + 1));
    query.set(prefix + ".day", String(date.getUTCDate()));
  }
  const result = await read(`reports:generate?${query}`);
  if (!result.ok) return unavailable;
  const report = await result.json();
  const cells = new Map<string, unknown>(
    (Array.isArray(report.headers) ? report.headers : []).map((header: { name?: unknown }, i: number) =>
      [String(header?.name), report.totals?.cells?.[i]?.value]),
  );
  const number = (cell: unknown) => (typeof cell === "string" && cell.trim() && Number.isFinite(Number(cell)) ? Number(cell) : null);
  const earnings = number(cells.get("ESTIMATED_EARNINGS"));
  if (earnings === null) return unavailable;
  const reading: AdsenseReading = { status: "ok", value: money(earnings, "USD"), usd: earnings };
  for (const [metric, key] of Object.entries(ADSENSE_COUNTS)) {
    const count = number(cells.get(metric));
    if (count !== null) Object.assign(reading, { [key]: count });
  }
  return reading;
}

async function paidInvoices(days: Days, now: number): Promise<RevenueReading> {
  const key = process.env.WASFUN_VITALS_STRIPE_READ_KEY?.trim() || process.env.STRIPE_SECRET_KEY?.trim();
  const monthly = process.env.STRIPE_PRICE_MEMBER_MONTHLY?.trim();
  const yearly = process.env.STRIPE_PRICE_MEMBER_YEARLY?.trim();
  if (!key || (!monthly && !yearly)) return notConnected;
  if (!/^(sk|rk)_live_/.test(key)) return unavailable;

  const stripe = new Stripe(key, { maxNetworkRetries: 0, timeout: 3_000 });
  const prices = new Set([monthly, yearly].filter(Boolean));
  const deadline = Date.now() + 7_000;
  const created = { gte: Math.floor((now - days * dayMs) / 1_000), lte: Math.floor(now / 1_000) };
  const amounts = new Map<string, number>();
  for await (const invoice of stripe.invoices.list({ status: "paid", created, limit: 100 })) {
    if (!invoice.livemode || Date.now() > deadline) return unavailable;
    let matching = false;
    let other = false;
    const lines = invoice.lines.has_more
      ? stripe.invoices.listLineItems(invoice.id!, { limit: 100 })
      : invoice.lines.data;
    for await (const line of lines) {
      if (Date.now() > deadline) return unavailable;
      const price = line.pricing?.price_details?.price;
      if (typeof price === "string" && prices.has(price)) matching = true;
      else other = true;
    }
    if (!matching) continue;
    // Discounts, account credits and taxes on a mixed invoice cannot reliably
    // be allocated to this site's plans using amount_paid.
    if (other) return unavailable;
    amounts.set(invoice.currency, (amounts.get(invoice.currency) ?? 0) + invoice.amount_paid);
  }
  if (!amounts.size) return { status: "ok", value: "No paid invoices in range" };
  const values = [...amounts.entries()].sort().map(([code, amount]) => {
    // ISK and UGX are transmitted in hundredths despite their zero-decimal ISO format.
    const digits = code === "isk" || code === "ugx" ? 2 :
      new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
    return money(amount / 10 ** digits, code);
  });
  return { status: "ok", value: values.join(" + ") };
}

function minorUnits(amount: number, code: string): string {
  const digits = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  return money(amount / 10 ** digits, code);
}

type PaddleTransactionPage = {
  data?: { currency_code?: string; details?: { totals?: { grand_total?: string } } }[];
  meta?: { pagination?: { has_more?: boolean; next?: string } };
};

/**
 * Completed Paddle transactions in range (subscriptions, renewals and 30-day
 * passes), summed per currency from Paddle's minor units. The Paddle account
 * sells only this site's plans, so every completed transaction counts. Live
 * only: a sandbox key reads as unavailable, never as revenue.
 */
export async function paddleRevenue(days: Days, now: number): Promise<RevenueReading> {
  const cfg = paddleConfig();
  if (!cfg) return notConnected;
  if (cfg.environment !== "production") return unavailable;
  const deadline = Date.now() + 7_000;
  const params = new URLSearchParams({
    status: "completed",
    "billed_at[GTE]": new Date(now - days * dayMs).toISOString(),
    "billed_at[LT]": new Date(now).toISOString(),
    per_page: "200",
  });
  let url: string | null = `${paddleApiBase(cfg.environment)}/transactions?${params}`;
  const amounts = new Map<string, number>();
  while (url) {
    if (Date.now() > deadline) return unavailable;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(3_000) });
    if (!res.ok) return unavailable;
    const page = (await res.json()) as PaddleTransactionPage;
    for (const txn of page.data ?? []) {
      const total = Number(txn.details?.totals?.grand_total);
      const code = txn.currency_code;
      if (!code || !Number.isFinite(total)) return unavailable;
      amounts.set(code, (amounts.get(code) ?? 0) + total);
    }
    url = page.meta?.pagination?.has_more ? page.meta.pagination.next ?? null : null;
  }
  if (!amounts.size) return { status: "ok", value: "No completed transactions in range" };
  return { status: "ok", value: [...amounts.entries()].sort().map(([code, amount]) => minorUnits(amount, code)).join(" + ") };
}

export async function loadRevenue(days: Days = 30) {
  const now = Date.now();
  const [report, stripe, paddle] = await Promise.all([
    adsenseReport(days, now).catch(() => noReport),
    paidInvoices(days, now).catch(() => unavailable),
    paddleRevenue(days, now).catch(() => unavailable),
  ]);
  return { ...report, stripe, paddle };
}
