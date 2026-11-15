// Which overlay data to use: the site's latest download, the copy cached from
// an earlier one, or what the installer shipped. Pure; the reads and the
// download are passed in (data.ts wires them to the app's commands).
//
// Only augments, champions and tiers are downloaded. The combos and pool rules
// stay as installed: the site does not publish them (they are member-only).

import type { ChampionTiers } from "../model/presentation";
import type { OverlayAugment, OverlayChampion, OverlayData, Withheld } from "./data";

export interface DataVersion {
  /** The game patch the catalog is for, as "26.21". */
  patch: string | null;
  /** When the site's pipeline wrote it (ISO 8601). */
  scrapedAt: string | null;
}

/** What /api/overlay/data serves. */
export interface OverlayUpdate {
  version: DataVersion;
  augments: OverlayAugment[];
  champions: OverlayChampion[];
  tiers: ChampionTiers;
  withheld: Withheld;
}

const NOTHING_WITHHELD: Withheld = { augmentStats: false, teammateScores: false };

function sameWithheld(a: Withheld | undefined, b: Withheld | undefined): boolean {
  const x = a ?? NOTHING_WITHHELD;
  const y = b ?? NOTHING_WITHHELD;
  return x.augmentStats === y.augmentStats && x.teammateScores === y.teammateScores;
}

/** The data with what the site withholds taken out (tiers and win rates), and the flags kept. */
function applyWithheld(data: OverlayData, withheld: Withheld): OverlayData {
  if (!withheld.augmentStats) return { ...data, withheld };
  return {
    ...data,
    augments: data.augments.map((augment) => ({ ...augment, win_rate: null })),
    tiers: { ...data.tiers, champions: {} },
    withheld,
  };
}

export type DataSource = "bundled" | "cached" | "fresh";

export interface LoadedOverlayData {
  data: OverlayData;
  version: DataVersion;
  source: DataSource;
}

export interface DataSourceDeps {
  /** The installer's files, with the version they were built from. */
  loadBundled(): Promise<{ data: OverlayData; version: DataVersion }>;
  /** The last update saved on this computer (anything; checked here); null if none. */
  readCache(): Promise<unknown>;
  /** The site's current update (anything; checked here); throws when offline. */
  fetchFresh(): Promise<unknown>;
  writeCache(update: OverlayUpdate): Promise<void>;
}

const PATCH = /^(\d+)\.(\d+)$/;

function patchParts(patch: string | null): [number, number] | null {
  const match = patch ? PATCH.exec(patch) : null;
  return match ? [Number(match[1]), Number(match[2])] : null;
}

function timeOf(value: string | null): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/**
 * Whether `candidate` is strictly newer than `current`: a higher patch, or the
 * same patch written later. A version that cannot be read never beats one that
 * can, and a tie is not newer, so equal data never replaces what is in use.
 */
export function isNewerVersion(candidate: DataVersion, current: DataVersion): boolean {
  const a = patchParts(candidate.patch);
  const b = patchParts(current.patch);
  if (a && !b) return true;
  if (!a) return false;
  if (b) {
    if (a[0] !== b[0]) return a[0] > b[0];
    if (a[1] !== b[1]) return a[1] > b[1];
  }
  const at = timeOf(candidate.scrapedAt);
  const bt = timeOf(current.scrapedAt);
  if (at === null) return false;
  return bt === null || at > bt;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === "string";
const isNullableString = (value: unknown) => value === null || isString(value);

const RARITIES = new Set(["silver", "gold", "prismatic"]);

function validAugment(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.slug) &&
    value.slug !== "" &&
    isString(value.name) &&
    isString(value.icon) &&
    isString(value.rarity) &&
    RARITIES.has(value.rarity) &&
    (value.win_rate === undefined || value.win_rate === null || typeof value.win_rate === "number")
  );
}

function validChampion(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.slug) &&
    value.slug !== "" &&
    isString(value.name) &&
    Array.isArray(value.tags) &&
    value.tags.every(isString)
  );
}

function validTiers(value: unknown): value is ChampionTiers {
  if (!isRecord(value) || !isRecord(value.champions)) return false;
  if (!isNullableString(value.provider) || !isNullableString(value.patch) || !isNullableString(value.dataDate)) {
    return false;
  }
  return Object.values(value.champions).every(
    (row) =>
      isRecord(row) && Object.values(row).every((tier) => Number.isInteger(tier) && (tier as number) >= 1 && (tier as number) <= 5),
  );
}

/** The version fields of a downloaded update; null if the patch or time cannot be read. */
function parseVersion(value: unknown): DataVersion | null {
  if (!isRecord(value) || !isString(value.patch) || !isString(value.scrapedAt)) return null;
  if (!patchParts(value.patch) || timeOf(value.scrapedAt) === null) return null;
  return { patch: value.patch, scrapedAt: value.scrapedAt };
}

/** A downloaded or cached update if it has the expected shape; null otherwise. */
export function parseOverlayUpdate(raw: unknown): OverlayUpdate | null {
  if (!isRecord(raw)) return null;
  const version = parseVersion(raw.version);
  if (!version) return null;
  const { augments, champions, tiers } = raw;
  if (!Array.isArray(augments) || augments.length === 0 || !augments.every(validAugment)) return null;
  if (!Array.isArray(champions) || champions.length === 0 || !champions.every(validChampion)) return null;
  if (!validTiers(tiers)) return null;
  const flags = isRecord(raw.withheld) ? raw.withheld : {};
  return {
    version,
    augments: augments as OverlayAugment[],
    champions: champions as OverlayChampion[],
    tiers,
    withheld: { augmentStats: flags.augmentStats === true, teammateScores: flags.teammateScores === true },
  };
}

function withUpdate(bundled: OverlayData, update: OverlayUpdate): OverlayData {
  return applyWithheld(
    {
      ...bundled,
      augments: update.augments,
      champions: update.champions,
      tiers: update.tiers,
    },
    update.withheld,
  );
}

/**
 * What to start with, before any download: the cached update if it is newer
 * than the installer's data, else the installer's data. A cache that cannot be
 * read or checked is ignored.
 */
export async function loadOverlayData(deps: DataSourceDeps): Promise<LoadedOverlayData> {
  const bundled = await deps.loadBundled();
  let cached: OverlayUpdate | null = null;
  try {
    cached = parseOverlayUpdate(await deps.readCache());
  } catch {
    cached = null;
  }
  if (cached && isNewerVersion(cached.version, bundled.version)) {
    return { data: withUpdate(bundled.data, cached), version: cached.version, source: "cached" };
  }
  // An older download still says what the site withholds: the installer's copy obeys it too.
  const withheld = cached?.withheld ?? NOTHING_WITHHELD;
  return { data: applyWithheld(bundled.data, withheld), version: bundled.version, source: "bundled" };
}

export type RefreshResult =
  | { status: "failed" }
  | { status: "unchanged" }
  | { status: "updated"; loaded: LoadedOverlayData };

/** Fetch and cache a newer copy; distinguish failure from a valid unchanged answer. */
export async function refreshOverlayData(
  current: LoadedOverlayData,
  deps: DataSourceDeps,
): Promise<RefreshResult> {
  let fresh: OverlayUpdate | null;
  try {
    fresh = parseOverlayUpdate(await deps.fetchFresh());
  } catch {
    return { status: "failed" };
  }
  if (!fresh) return { status: "failed" };
  const newer = isNewerVersion(fresh.version, current.version);
  const switched = !sameWithheld(fresh.withheld, current.data.withheld);
  if (!newer && !switched) return { status: "unchanged" };
  if (!newer) {
    try {
      await deps.writeCache(fresh);
    } catch {
      // Not saved: this run still obeys it.
    }
    // Same data, a switch flipped. Back on with the same version: the download's
    // tiers are the current ones; on an older download only the flags change.
    const sameVersion = !isNewerVersion(current.version, fresh.version);
    const data = sameVersion ? withUpdate(current.data, fresh) : applyWithheld(current.data, fresh.withheld);
    return { status: "updated", loaded: { ...current, data } };
  }
  try {
    await deps.writeCache(fresh);
  } catch {
    // Not saved: this run still uses it; the next offline start uses the older copy.
  }
  // The combos and pool rules are the installer's, which `current` still carries.
  return { status: "updated", loaded: { data: withUpdate(current.data, fresh), version: fresh.version, source: "fresh" } };
}

/** "26.21 (2026-11-03)": the patch and day of the data in use. */
export function describeDataVersion(version: DataVersion): string {
  const day = version.scrapedAt ? version.scrapedAt.slice(0, 10) : null;
  return `${version.patch ?? "?"} (${day ?? "?"})`;
}
