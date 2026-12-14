import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { activityLoader, type readLiveActivity } from "./activity";
import { emptyOverlayData, loadOverlayData, PARTICIPANT_FIELDS, BATCH_STATUSES } from "./overlay-data";
import { parseOverlayStore, readOverlayStore, STORE_MAX_AGE_MS, type OverlayStore, type StoreActivity } from "./overlay-store";

const now = new Date("2026-12-08T17:00:00Z");
const activity: StoreActivity = { games24h: 40, games7d: 300, uploaders: 25, uploaders24h: 9, gradedGames: 12, gradedDevices: 4, repeatDevices: 2 };
const file = (at: string, extra: Record<string, unknown> = {}) => JSON.stringify({
  version: 1, at, copiedAt: at, source: "bigquery",
  overlay: { ...emptyOverlayData(now, "ok"), status: undefined, at: undefined, games: 1234 },
  activity, ...extra,
});

test("a fresh copy is read; stale, future, malformed or wrong-shape files count as missing", () => {
  expect(parseOverlayStore(file("2026-12-08T16:41:00Z"), now)).toMatchObject({ at: "2026-12-08T16:41:00Z", activity, overlay: { games: 1234 } });
  expect(parseOverlayStore(file(new Date(now.getTime() - STORE_MAX_AGE_MS - 1000).toISOString()), now)).toBeNull();
  expect(parseOverlayStore(file("2026-12-08T18:00:00Z"), now)).toBeNull();
  expect(parseOverlayStore("{not json", now)).toBeNull();
  expect(parseOverlayStore(file("2026-12-08T16:41:00Z", { version: 2 }), now)).toBeNull();
  expect(parseOverlayStore(file("2026-12-08T16:41:00Z", { activity: { ...activity, uploaders: -1 } }), now)).toBeNull();
  expect(parseOverlayStore(file("2026-12-08T16:41:00Z", { activity: { ...activity, games7d: 1.5 } }), now)).toBeNull();
});

test("first-week Windows counts accept only complete, nested totals and discard identifiers", async () => {
  const cn = { registered: 6, shared: 4, graded: 3, repeat: 1 };
  const other = { registered: 0, shared: 0, graded: 0, repeat: 0 };
  const unknown = { ...other, registered: 7 };
  const raw = JSON.parse(file(now.toISOString()));
  const read = (windowsFirstWeek: unknown) => parseOverlayStore(JSON.stringify({
    ...raw, overlay: { ...raw.overlay, windowsFirstWeek },
  }), now);
  const copy = read({ cn: { ...cn, deviceId: "private" }, other, unknown, extra: "private" });
  const data = await loadOverlayData(now, async () => copy);
  expect(data.windowsFirstWeek).toEqual({ cn, other, unknown });
  for (const bad of [undefined, null, { cn, other }, { cn, other, unknown: null },
    ...[{ registered: null }, { shared: 7 }, { shared: 1 }, { graded: 1.2 }, { repeat: -1 }, { repeat: 4 },
      { shared: "4" }, { registered: 2 ** 53 }].map((patch) => ({ cn: { ...cn, ...patch }, other, unknown }))]) {
    expect(read(bad)?.overlay).toMatchObject({ games: 1234, windowsFirstWeek: null });
  }
});

test("a missing file reads as no copy, never as zeros", async () => {
  expect(await readOverlayStore(now, async () => { throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); })).toBeNull();
});

test("the match-store section uses the copy when it is fresh", async () => {
  const copy = parseOverlayStore(file("2026-12-08T16:41:00Z"), now) as OverlayStore;
  expect(await loadOverlayData(now, async () => copy)).toMatchObject({ status: "ok", source: "bigquery", at: "2026-12-08T16:41:00Z", games: 1234 });
});

test("activity: the copy replaces the heavy scans; without one a full live reading is reused for 10 minutes", async () => {
  const read = vi.fn(async (at: Date, heavy: StoreActivity | null = null) => ({
    at: at.toISOString(), accounts: 3, newAccounts: 0, signedIn: 1, anonymous: 5, linked: 1, newAnonymous: 0, newLinked: 0,
    ...(heavy ?? { games24h: 7, games7d: 70, uploaders: 6, uploaders24h: 2, gradedGames: 1, gradedDevices: 1, repeatDevices: 0 }),
  })) as unknown as typeof readLiveActivity;
  const load = activityLoader(read);
  const copy = parseOverlayStore(file("2026-12-08T16:41:00Z"), now) as OverlayStore;
  expect(await load(now, async () => copy)).toMatchObject({ games7d: 300, heavySource: "bigquery", heavyAt: "2026-12-08T16:41:00Z" });
  expect(read).toHaveBeenLastCalledWith(now, activity);

  const none = async () => null;
  expect(await load(now, none)).toMatchObject({ games7d: 70, heavySource: "supabase", heavyAt: now.toISOString() });
  expect(read).toHaveBeenLastCalledWith(now);
  const later = new Date(now.getTime() + 5 * 60_000);
  expect(await load(later, none)).toMatchObject({ games7d: 70, heavyAt: now.toISOString() });
  expect(read).toHaveBeenLastCalledWith(later, expect.objectContaining({ games7d: 70 }));
  const expired = new Date(now.getTime() + 11 * 60_000);
  await load(expired, none);
  expect(read).toHaveBeenLastCalledWith(expired);
});

test("a partial live reading is not reused", async () => {
  const read = vi.fn(async (at: Date) => ({
    at: at.toISOString(), accounts: null, newAccounts: null, signedIn: null, anonymous: null, linked: null, newAnonymous: null, newLinked: null,
    games24h: 7, games7d: 70, uploaders: null, uploaders24h: null, gradedGames: 1, gradedDevices: 1, repeatDevices: 0,
  })) as unknown as typeof readLiveActivity;
  const load = activityLoader(read);
  await load(now, async () => null);
  await load(new Date(now.getTime() + 60_000), async () => null);
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith(new Date(now.getTime() + 60_000));
});

test("the BigQuery mirror reports the same participant fields and batch statuses as the page", () => {
  const python = readFileSync("scripts/bigquery_mirror.py", "utf8");
  const block = python.slice(python.indexOf("PARTICIPANT_FIELDS = ["), python.indexOf("]\nBATCH_STATUSES"));
  const fields = [...block.matchAll(/\("(\w+)", "([^"]+)",/g)].map(([, column, label]) => ({ column, label }));
  expect(fields).toEqual(PARTICIPANT_FIELDS.map(({ column, label }) => ({ column, label })));
  expect(python).toContain(`BATCH_STATUSES = ${JSON.stringify(BATCH_STATUSES).replaceAll(",", ", ")}`);
});
