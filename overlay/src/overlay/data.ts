import type {
  ChampionBaseStats,
  ChampionTag,
  PoolRules,
} from "../scoring";
import type { LocalizedNames } from "../model/names";
import type { ChampionTiers } from "../model/presentation";
import { invoke } from "@tauri-apps/api/core";
import {
  loadOverlayData as loadFromSources,
  refreshOverlayData as refreshFromSources,
  type DataSourceDeps,
  type DataVersion,
  type LoadedOverlayData,
} from "./dataSource";

// The data the installer ships (`overlay/public/data`, copied from the site's
// generated `public/data` by scripts/sync-data.mjs).

export interface OverlayAugment extends LocalizedNames {
  slug: string;
  /** CDragon's roster id, the client's number for the augment in match history. */
  rosterId?: number;
  name: string;
  rarity: "silver" | "gold" | "prismatic";
  win_rate: number | null;
  icon: string;
  description?: string;
  wikiDescription?: string;
  notes?: string[];
  set?: string;
  wikiSet?: string;
  kit_tags?: ChampionTag[];
  flags?: {
    system_breaker?: boolean;
    lifecycle?: string;
  };
}

export interface OverlayChampion extends LocalizedNames {
  slug: string;
  /** Riot's champion key, the number the League client uses, as text. */
  id?: string;
  name: string;
  win_rate: number | null;
  tags: string[];
  kit_tags?: ChampionTag[];
  baseStats?: ChampionBaseStats;
}

export interface OverlayCombo {
  champion: string;
  augment: string;
  augmentSlug?: string;
  tier: string;
}

export interface OverlayData {
  augments: OverlayAugment[];
  champions: OverlayChampion[];
  combos: OverlayCombo[];
  poolRules: PoolRules;
  /** ARAMKit's tier per champion and augment, the grade each card shows. */
  tiers: ChampionTiers;
}

export async function loadJson<T>(path: string): Promise<T> {
  const response = await fetch(new URL(path, window.location.origin));
  if (!response.ok) {
    throw new Error(`Failed to load ${path}: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

/** The files the installer ships. */
export async function loadBundledOverlayData(): Promise<OverlayData> {
  const [augments, champions, combos, poolRules, tiers] = await Promise.all([
    loadJson<{ augments: OverlayAugment[] }>("/data/augments.json"),
    loadJson<{ champions: OverlayChampion[] }>("/data/champions.json"),
    loadJson<{ combos: OverlayCombo[] }>("/data/combos.json"),
    loadJson<PoolRules>("/data/pool-rules.json"),
    loadJson<ChampionTiers>("/data/champion-tiers.json"),
  ]);
  return {
    augments: augments.augments,
    champions: champions.champions,
    combos: combos.combos,
    poolRules,
    tiers,
  };
}

/** Which data the installer was built from (sync-data.mjs writes it); unknown if missing. */
async function loadBundledVersion(): Promise<DataVersion> {
  try {
    const raw = await loadJson<Partial<DataVersion>>("/data/data-version.json");
    return {
      patch: typeof raw.patch === "string" ? raw.patch : null,
      scrapedAt: typeof raw.scrapedAt === "string" ? raw.scrapedAt : null,
    };
  } catch {
    return { patch: null, scrapedAt: null };
  }
}

/**
 * The app's data sources: the installer's files, the copy saved in the app's
 * data folder, and the site's `/api/overlay/data` (fetched and saved by the
 * Rust side, the same on Windows and macOS).
 */
const dataSourceDeps: DataSourceDeps = {
  loadBundled: async () => {
    const [data, version] = await Promise.all([loadBundledOverlayData(), loadBundledVersion()]);
    return { data, version };
  },
  readCache: () => invoke<unknown>("read_overlay_data_cache"),
  fetchFresh: () => invoke<unknown>("fetch_overlay_data"),
  writeCache: (update) => invoke<void>("write_overlay_data_cache", { data: update }),
};

/** What to start with: the cached update if newer than the installer's data, else the installer's. */
export function loadOverlayData(): Promise<LoadedOverlayData> {
  return loadFromSources(dataSourceDeps);
}

/** The site's latest data if newer than `current`; null when offline, malformed or not newer. */
export function refreshOverlayData(current: LoadedOverlayData): Promise<LoadedOverlayData | null> {
  return refreshFromSources(current, dataSourceDeps);
}
