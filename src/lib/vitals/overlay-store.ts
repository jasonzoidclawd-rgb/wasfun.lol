import { readFile } from "node:fs/promises";
import type { Count, OverlayData, WindowsFirstWeek, WindowsWeekCounts } from "./overlay-data";

/**
 * /admin/vitals' match-store counts, computed hourly on the BigQuery copy by scripts/bigquery_mirror.py
 * (owner decision 2026-12-08: the same counts read live from Supabase on every refresh used up its Disk IO
 * budget). The page reads this file; Supabase is read only while there is no fresh file.
 */
export const OVERLAY_STORE_FILE = "/opt/wasfun/shared/vitals/overlay-store.json";
/** The mirror runs hourly; past this the copy is treated as missing, not shown as current. */
export const STORE_MAX_AGE_MS = 3 * 3_600_000;

export type StoreActivity = {
  games24h: Count; games7d: Count; uploaders: Count; uploaders24h: Count;
  gradedGames: Count; gradedDevices: Count; repeatDevices: Count;
};
export type OverlayStore = {
  at: string;
  copiedAt: string;
  overlay: Omit<OverlayData, "status" | "at" | "source">;
  activity: StoreActivity;
};

const isCount = (value: unknown): value is Count => value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);

function weekCounts(value: unknown): WindowsWeekCounts | null {
  if (!value || typeof value !== "object") return null;
  const { registered, shared, graded, repeat } = value as Record<string, unknown>;
  const valid = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  if (!valid(registered) || !valid(shared) || !valid(graded) || !valid(repeat)) return null;
  if (registered < shared || shared < graded || graded < repeat) return null;
  return { registered, shared, graded, repeat };
}

/** A missing or partial breakdown leaves the rest of the hourly copy usable. */
function windowsFirstWeek(value: unknown): WindowsFirstWeek | null {
  if (!value || typeof value !== "object") return null;
  const rows = value as Record<string, unknown>;
  const cn = weekCounts(rows.cn), other = weekCounts(rows.other), unknown = weekCounts(rows.unknown);
  return cn && other && unknown ? { cn, other, unknown } : null;
}

/** The parsed file, or null when it is absent, unreadable, the wrong shape, or older than STORE_MAX_AGE_MS. */
export function parseOverlayStore(text: string, now: Date): OverlayStore | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const at = typeof r.at === "string" ? Date.parse(r.at) : NaN;
  if (r.version !== 1 || !Number.isFinite(at) || now.getTime() - at > STORE_MAX_AGE_MS || at - now.getTime() > 300_000) return null;
  const overlay = r.overlay as Record<string, unknown> | undefined;
  const activity = r.activity as Record<string, unknown> | undefined;
  if (!overlay || !activity) return null;
  const activityKeys = ["games24h", "games7d", "uploaders", "uploaders24h", "gradedGames", "gradedDevices", "repeatDevices"];
  if (!activityKeys.every((key) => isCount(activity[key]))) return null;
  if (!isCount(overlay.games) || !Array.isArray(overlay.days) || !Array.isArray(overlay.fields)) return null;
  return {
    at: r.at as string,
    copiedAt: typeof r.copiedAt === "string" ? r.copiedAt : (r.at as string),
    overlay: { ...overlay as OverlayStore["overlay"], windowsFirstWeek: windowsFirstWeek(overlay.windowsFirstWeek) },
    activity: Object.fromEntries(activityKeys.map((key) => [key, activity[key]])) as StoreActivity,
  };
}

export async function readOverlayStore(now = new Date(), read: (path: string) => Promise<string> = (path) => readFile(path, "utf8")): Promise<OverlayStore | null> {
  try {
    return parseOverlayStore(await read(OVERLAY_STORE_FILE), now);
  } catch {
    return null;
  }
}
