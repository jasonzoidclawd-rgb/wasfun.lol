type SeriesKey = "sessions" | "visitors" | "clicks" | "impressions" | "downloads" | "updates" | "games";

export type Metric = { day: string; value: number; capped?: boolean };

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

type Comment = { body?: string; user?: { login?: string; type?: string } };

export function readReports(comments: Comment[]) {
  const series = Object.fromEntries(
    ["sessions", "visitors", "clicks", "impressions", "downloads", "updates", "games"].map((key) => [key, new Map<string, Metric>()]),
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
    const devices = body.match(/匿名安裝（對局分享）共 (\d+) 個/);
    const linked = body.match(/登入帳號綁定的裝置共 (\d+) 台/);
    const users = body.match(/帳號共 (\d+) 個/);
    latest = {
      at: new Date(time).toISOString(),
      anonymous: devices ? Number(devices[1]) : null,
      linked: linked ? Number(linked[1]) : null,
      accounts: users ? Number(users[1]) : null,
      games7d: count(a?.games_7d) ?? (games ? Number(games[2]) : null),
      games24h: count(a?.games) ?? (games ? Number(games[1]) : null),
      capped,
      uploaders: count(a?.uploaders_7d),
      gradedGames: count(a?.badges_7d?.games),
      gradedDevices: count(a?.badges_7d?.devices),
      repeatDevices: count(a?.badges_7d?.repeat_devices),
    };
  }
  return { series, latest };
}
