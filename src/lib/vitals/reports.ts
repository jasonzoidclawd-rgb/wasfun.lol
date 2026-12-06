const seriesKeys = ["sessions", "visitors", "bots", "clicks", "impressions", "bingClicks", "bingImpressions",
  "downloads", "updates", "games"] as const;
type SeriesKey = typeof seriesKeys[number];
export type ReportRow = { label: string; value: number; clicks?: number };

export type Metric = { day: string; value: number; capped?: boolean };

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

type Comment = { body?: string; user?: { login?: string; type?: string } };

function section(body: string, title: string): string {
  return body.split(/^### /m).find((part) => part.startsWith(title))?.split("<!--")[0] ?? "";
}

function nestedRows(report: string, heading: string): ReportRow[] {
  const lines = report.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`- ${heading}（`));
  if (start < 0) return [];
  const rows: ReportRow[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith("  - ")) break;
    const row = line.match(/^  - (.+?)(?: |(?<=」))(\d+)(?:／(\d+))?$/);
    if (row) rows.push({ label: row[1].replace(/^`(.*)`$|^「(.*)」$/u, "$1$2"), value: Number(row[2]),
      ...(row[3] === undefined ? {} : { clicks: Number(row[3]) }) });
  }
  return rows;
}

function inlineRows(report: string, heading: string): ReportRow[] {
  const prefix = `- ${heading}（曝光）：`;
  const raw = report.split("\n").find((line) => line.startsWith(prefix))?.slice(prefix.length) ?? "";
  return Array.from(raw.matchAll(/(?:^|、)(?:「([^」]+)」|([^、]+?))\s*(\d+)(?=、|$)/gu),
    ([, query, country, value]) => ({ label: (query ?? country).trim(), value: Number(value) }));
}

export function readBreakdowns(body: string) {
  const clarity = section(body, "網站造訪（Microsoft Clarity）");
  const google = section(body, "Google 搜尋（Search Console）");
  const bing = section(body, "Bing 搜尋");
  return {
    countries: nestedRows(clarity, "國家／地區"),
    pages: nestedRows(clarity, "熱門頁面"),
    referrers: nestedRows(clarity, "來源"),
    devices: nestedRows(clarity, "裝置"),
    googleCountries: inlineRows(google, "國家"),
    googleQueries: inlineRows(google, "搜尋字詞"),
    bingPages: nestedRows(bing, "頁面"),
    bingQueries: nestedRows(bing, "搜尋字詞"),
    bingDay: bing.match(/Bing 最新資料到 (\d{4}-\d{2}-\d{2})/)?.[1] ?? null,
    bingStatus: bing.includes("找不到已驗證的 wasfun.lol") ? "property" as const
      : bing.includes("讀取失敗") ? "error" as const
      : bing.includes("尚未設定") ? "unconfigured" as const
      : "unavailable" as const,
  };
}

export type GooglePageQuery = { query: string; impressions: number; clicks: number; position: number };
export type GooglePageRow = ReportRow & { position?: number; topQueries?: GooglePageQuery[] };
export type GoogleDailyPoint = { day: string; clicks: number; impressions: number };

type Reading = {
  at: string;
  clarity: { sessions: number; visitors: number; bots: number; countries: ReportRow[]; pages: ReportRow[]; referrers: ReportRow[]; devices: ReportRow[] } | null;
  google: { day: string; provisional: boolean; clicks: number; impressions: number; countries: ReportRow[]; queries: ReportRow[]; pages?: GooglePageRow[]; daily?: GoogleDailyPoint[] } | null;
  bing: { day: string; clicks: number; impressions: number; pages: ReportRow[]; queries: ReportRow[] } | null;
  bingStatus: ReturnType<typeof readBreakdowns>["bingStatus"];
};

function latestReading(comments: Comment[]): Reading | null {
  let latest: Reading | null = null;
  for (const { body, user } of comments) {
    if (user?.login !== "github-actions[bot]" || user.type !== "Bot") continue;
    const marker = body?.match(/<!-- traffic-vitals-reading (.+) -->/)?.[1];
    if (!marker) continue;
    try {
      const item: Reading = JSON.parse(marker);
      if (!Number.isFinite(Date.parse(item.at)) || (latest && Date.parse(latest.at) >= Date.parse(item.at))) continue;
      const validRows = (rows: unknown) => Array.isArray(rows) && rows.every(row =>
        row && typeof row.label === "string" && count(row.value) !== null &&
        (row.clicks === undefined || count(row.clicks) !== null));
      const validPages = (rows: unknown) => rows === undefined || (validRows(rows) && (rows as GooglePageRow[]).every(row =>
        (row.position === undefined || (typeof row.position === "number" && Number.isFinite(row.position))) &&
        (row.topQueries === undefined || (Array.isArray(row.topQueries) && row.topQueries.every(q =>
          q && typeof q.query === "string" && count(q.impressions) !== null && count(q.clicks) !== null && typeof q.position === "number")))));
      const validDaily = (rows: unknown) => rows === undefined || (Array.isArray(rows) && rows.every(d =>
        d && typeof d.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.day) && count(d.clicks) !== null && count(d.impressions) !== null));
      const { clarity, google, bing } = item;
      if (clarity && (![clarity.sessions, clarity.visitors, clarity.bots].every(n => count(n) !== null) ||
        ![clarity.countries, clarity.pages, clarity.devices, clarity.referrers].every(validRows))) continue;
      if (google && (!validRows(google.queries) || !validRows(google.countries) || !validPages(google.pages) || !validDaily(google.daily) ||
        count(google.clicks) === null || count(google.impressions) === null || !/^\d{4}-\d{2}-\d{2}$/.test(google.day))) continue;
      if (bing && (!validRows(bing.queries) || !validRows(bing.pages) ||
        count(bing.clicks) === null || count(bing.impressions) === null)) continue;
      // A count collected during the same Pacific reporting day is partial
      // even if Search Console omitted its incomplete-date metadata.
      if (google && new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(item.at)) === google.day) {
        google.provisional = true;
      }
      latest = item;
    } catch { /* Keep the last valid report. */ }
  }
  return latest;
}

export function readReports(comments: Comment[]) {
  const series = Object.fromEntries(
    seriesKeys.map((key) => [key, new Map<string, Metric>()]),
  ) as Record<SeriesKey, Map<string, Metric>>;
  const states = comments.flatMap(({ body, user }) => {
    const marker = body?.match(/<!-- traffic-report-state (.+) -->/)?.[1];
    if (user?.login !== "github-actions[bot]" || user.type !== "Bot" || !body || !marker) return [];
    try {
      const state = JSON.parse(marker);
      const time = Date.parse(state.generated_at);
      return Number.isFinite(time) ? [{ state, time, body }] : [];
    } catch {
      return [];
    }
  }).sort((a, b) => a.time - b.time);

  function add(key: SeriesKey, day: string, value: unknown, capped = false) {
    const n = count(value);
    if (n !== null) series[key].set(day, { day, value: n, capped });
  }

  let latest = null;
  for (const { state, time, body } of states) {
    const day = new Date(time + 8 * 3600_000).toISOString().slice(0, 10);
    add("sessions", day, state.clarity?.sessions);
    add("visitors", day, state.clarity?.users);
    add("bots", day, state.clarity?.bots);
    add("bingClicks", day, state.bing?.clicks_7d);
    add("bingImpressions", day, state.bing?.impressions_7d);
    add("downloads", day, state.downloads?.installers);
    add("updates", day, state.downloads?.update_checks);
    const search = state.search_console;
    if (typeof search?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.day)) {
      add("clicks", search.day, search.clicks);
      add("impressions", search.day, search.impressions);
    }
    const a = state.overlay_activity;
    const games = body.match(/上傳對局：過去 24 小時 (\d+) 場，過去 7 天 (\d+)(\+)? 場/);
    const capped = Boolean(games?.[3] && !a);
    add("games", day, count(a?.games) ?? (games ? Number(games[1]) : null), capped);
    const devices = body.match(/匿名安裝（對局分享）共 (\d+) 個，新增 (\d+)/);
    const linked = body.match(/登入帳號綁定的裝置共 (\d+) 台，新綁定 (\d+)/);
    const users = body.match(/帳號共 (\d+) 個，過去 24 小時新增 (\d+)、登入 (\d+)/);
    const anonymousUploaders = count(a?.uploading_anonymous_devices_24h);
    const linkedUploaders = count(a?.uploading_linked_devices_24h);
    latest = {
      at: new Date(time).toISOString(),
      anonymous: devices ? Number(devices[1]) : null,
      linked: linked ? Number(linked[1]) : null,
      accounts: users ? Number(users[1]) : null,
      newAccounts: users ? Number(users[2]) : null,
      signedIn: users ? Number(users[3]) : null,
      newAnonymous: devices ? Number(devices[2]) : null,
      newLinked: linked ? Number(linked[2]) : null,
      uploaders24h: anonymousUploaders !== null && linkedUploaders !== null
        ? anonymousUploaders + linkedUploaders
        : null,
      breakdowns: readBreakdowns(body),
      bingReported: count(state.bing?.clicks_7d) !== null,
      games7d: count(a?.games_7d) ?? (games ? Number(games[2]) : null),
      games24h: count(a?.games) ?? (games ? Number(games[1]) : null),
      capped,
      uploaders: count(a?.uploaders_7d),
      gradedGames: count(a?.badges_7d?.games),
      gradedDevices: count(a?.badges_7d?.devices),
      repeatDevices: count(a?.badges_7d?.repeat_devices),
    };
  }
  return { series, latest, traffic: latestReading(comments) };
}
