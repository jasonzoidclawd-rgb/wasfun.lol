/**
 * /admin/vitals #overlay-data: what the overlay has collected into the match store
 * (telemetry_matches / telemetry_participants / telemetry_round_choices, filled from
 * each upload by src/lib/telemetry/drain.ts). Owner-only; only counts leave this module,
 * never a game, a device or a player, and never a win rate (Riot policy risk).
 * Every count is read live from Supabase with PostgREST's exact count; a count that
 * cannot be read is null and shows as a gap, never as zero.
 */

/** Participant columns the page reports a fill count for, with the PostgREST filter that means "has a value". */
export const PARTICIPANT_FIELDS = [
  { column: "champion_slug", label: "Champion", filter: "not.is.null" },
  { column: "augment_slugs", label: "Augments", filter: "neq.{}" },
  { column: "item_ids", label: "Items", filter: "neq.{}" },
  { column: "damage_taken", label: "Damage taken", filter: "not.is.null" },
  { column: "damage_self_mitigated", label: "Damage self-mitigated", filter: "not.is.null" },
  { column: "time_ccing_others", label: "Time crowd-controlling others", filter: "not.is.null" },
  { column: "gold_earned", label: "Gold earned", filter: "not.is.null" },
  { column: "champ_level", label: "Champion level", filter: "not.is.null" },
  { column: "heals_on_teammates", label: "Healing on teammates", filter: "not.is.null" },
  { column: "damage_shielded_on_teammates", label: "Shielding on teammates", filter: "not.is.null" },
  { column: "augment_damage", label: "Damage dealt by augments", filter: "not.is.null" },
] as const;

export const BATCH_STATUSES = ["processed", "stored", "quarantined"] as const;

export type Count = number | null;
export type OverlayData = {
  status: "ok" | "not-connected";
  at: string;
  games: Count;
  bySource: { ownedHistory: Count; snowball: Count };
  screenGames: Count;
  byPatch: { patch: string; games: Count }[] | null;
  days: { day: string; games: Count; partial: boolean }[];
  participants: Count;
  fields: { column: string; label: string; filled: Count }[];
  rounds: { total: Count; selected: Count; graded: Count };
  batches: Record<(typeof BATCH_STATUSES)[number], Count>;
  uploaders: Count;
  versions: { version: string; devices: number }[] | null;
};

/** "26.23" > "26.5" > "25.24": game patches compared as numbers, newest first. */
export function comparePatches(a: string, b: string) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (d) return Number.isNaN(d) ? b.localeCompare(a) : d;
  }
  return 0;
}

const taipeiDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });

/** The last `count` Taipei calendar days, oldest first, each with its UTC window; the last one is today and still filling. */
export function taipeiDays(now: Date, count: number) {
  const today = taipeiDate.format(now);
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(Date.parse(`${today}T00:00:00+08:00`) - (count - 1 - i) * 86_400_000);
    const day = taipeiDate.format(start);
    return { day, start: start.toISOString(), end: new Date(start.getTime() + 86_400_000).toISOString(), partial: i === count - 1 };
  });
}

/** Overlay versions the registered devices reported, most devices first. */
export function versionCounts(rows: { overlay_version: string | null }[]) {
  const counts = new Map<string, number>();
  for (const { overlay_version } of rows) {
    const version = overlay_version?.trim() || "not reported";
    counts.set(version, (counts.get(version) ?? 0) + 1);
  }
  return [...counts].map(([version, devices]) => ({ version, devices }))
    .sort((a, b) => b.devices - a.devices || comparePatches(a.version, b.version));
}

type Request = (path: string, params: URLSearchParams, method?: "GET" | "HEAD") => Promise<Response>;

export async function readOverlayData(now = new Date(), request?: Request): Promise<OverlayData> {
  const at = now.toISOString();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const days = taipeiDays(now, 14);
  const empty: OverlayData = {
    status: "not-connected", at, games: null, bySource: { ownedHistory: null, snowball: null }, screenGames: null,
    byPatch: null, days: days.map(({ day, partial }) => ({ day, games: null, partial })), participants: null,
    fields: PARTICIPANT_FIELDS.map(({ column, label }) => ({ column, label, filled: null })),
    rounds: { total: null, selected: null, graded: null },
    batches: { processed: null, stored: null, quarantined: null }, uploaders: null, versions: null,
  };
  if (!request && (!base || !key)) return empty;
  const signal = AbortSignal.timeout(10_000);
  const send: Request = request ?? (async (path, params, method = "GET") => {
    const url = new URL(path, base);
    url.search = params.toString();
    const response = await fetch(url, {
      method, signal, cache: "no-store",
      headers: { apikey: key!, Authorization: `Bearer ${key}`, ...(method === "HEAD" ? { Prefer: "count=exact" } : {}) },
    });
    if (!response.ok) throw new Error("Overlay data source unavailable");
    return response;
  });

  async function count(table: string, filters: [string, string][] = []): Promise<Count> {
    try {
      const params = new URLSearchParams([["select", "*"], ...filters]);
      const response = await send(`/rest/v1/${table}`, params, "HEAD");
      const total = response.headers.get("content-range")?.match(/\/(\d+)$/);
      return total ? Number(total[1]) : null;
    } catch {
      return null;
    }
  }

  async function* rows<T>(table: string, params: URLSearchParams): AsyncGenerator<T> {
    params.set("limit", "1000");
    for (let offset = 0; offset < 200_000;) {
      params.set("offset", String(offset));
      const page: T[] = await (await send(`/rest/v1/${table}`, params)).json();
      if (!Array.isArray(page)) throw new Error("Invalid overlay data response");
      if (!page.length) return;
      yield* page;
      offset += page.length;
    }
    throw new Error("Overlay data source too large to page");
  }

  // PostgREST has no DISTINCT: walk the patch index one value at a time.
  async function patches() {
    const found: string[] = [];
    for (let i = 0; i < 60; i++) {
      const params = new URLSearchParams([["select", "patch"], ["order", "patch.desc"], ["limit", "1"]]);
      if (found.length) params.set("patch", `lt.${found.at(-1)}`);
      const [row]: { patch: string }[] = await (await send("/rest/v1/telemetry_matches", params)).json();
      if (!row) return found;
      found.push(row.patch);
    }
    throw new Error("Too many patches");
  }

  async function byPatch() {
    try {
      const list = (await patches()).sort(comparePatches);
      return Promise.all(list.map(async (patch) => ({ patch, games: await count("telemetry_matches", [["patch", `eq.${patch}`]]) })));
    } catch {
      return null;
    }
  }

  async function uploaders() {
    try {
      const devices = new Set<string>();
      const params = new URLSearchParams([["select", "device_id"], ["order", "id"]]);
      for await (const row of rows<{ device_id: string }>("telemetry_batches", params)) devices.add(row.device_id);
      return devices.size;
    } catch {
      return null;
    }
  }

  async function versions() {
    try {
      const list: { overlay_version: string | null }[] = [];
      const params = new URLSearchParams([["select", "overlay_version"], ["order", "id"]]);
      for await (const row of rows<{ overlay_version: string | null }>("devices", params)) list.push(row);
      return versionCounts(list);
    } catch {
      return null;
    }
  }

  const [games, ownedHistory, snowball, screenGames, patchCounts, dayCounts, participants, fields,
    roundsTotal, selected, graded, batchCounts, uploaderCount, versionList] = await Promise.all([
    count("telemetry_matches"),
    count("telemetry_matches", [["source", "eq.owned-history"]]),
    count("telemetry_matches", [["source", "eq.snowball"]]),
    count("telemetry_matches", [["contributor_slot", "not.is.null"]]),
    byPatch(),
    Promise.all(days.map(({ start, end }) => count("telemetry_matches", [["collected_at", `gte.${start}`], ["collected_at", `lt.${end}`]]))),
    count("telemetry_participants"),
    Promise.all(PARTICIPANT_FIELDS.map(({ column, filter }) => count("telemetry_participants", [[column, filter]]))),
    count("telemetry_round_choices"),
    count("telemetry_round_choices", [["selected_augment_slug", "not.is.null"]]),
    count("telemetry_round_choices", [["shown_tiers", "not.is.null"]]),
    Promise.all(BATCH_STATUSES.map((status) => count("telemetry_batches", [["status", `eq.${status}`]]))),
    uploaders(),
    versions(),
  ]);

  return {
    status: "ok", at, games, bySource: { ownedHistory, snowball }, screenGames, byPatch: patchCounts,
    days: days.map(({ day, partial }, i) => ({ day, games: dayCounts[i], partial })),
    participants,
    fields: PARTICIPANT_FIELDS.map(({ column, label }, i) => ({ column, label, filled: fields[i] })),
    rounds: { total: roundsTotal, selected, graded },
    batches: Object.fromEntries(BATCH_STATUSES.map((status, i) => [status, batchCounts[i]])) as OverlayData["batches"],
    uploaders: uploaderCount, versions: versionList,
  };
}
