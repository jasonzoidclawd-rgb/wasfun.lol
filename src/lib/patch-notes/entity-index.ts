import { patchLocaleChain, siteLocaleFor } from "@/i18n/locales";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import type { PatchEntityRef } from "@/lib/types";

/**
 * Catalog lookups for patch rows: the icon and the localized display name of
 * the champion, item or augment a change points at. CDragon diff rows carry
 * English names for champions and items in every locale slot, so names
 * resolve through the catalog first (docs/agents/data-and-contracts.md "Localization Is Data
 * Architecture"); the row's own names are the fallback.
 */

export type PatchEntityKind = "champion" | "item" | "augment";

export interface PatchEntityInfo extends LocalizedNameRecord {
  icon?: string;
  rarity?: string;
  /** Champion tier (S+..C); item catalog rows use the field for their class. */
  tier?: string | null;
  /** An augment's Riot id (`TheBoomAndTheBass`), the key of its in-game tooltip. */
  augmentId?: string;
}

export interface PatchEntityIndex {
  champion: Map<string, PatchEntityInfo>;
  item: Map<string, PatchEntityInfo>;
  augment: Map<string, PatchEntityInfo>;
}

type CatalogRow = LocalizedNameRecord & {
  slug?: string;
  id?: string | number;
  icon?: string;
  rarity?: string;
  tier?: string | null;
  augmentId?: string;
};

function pick(row: CatalogRow): PatchEntityInfo {
  const localizedNames = Object.fromEntries(
    Object.entries(row).filter(([key]) => key.startsWith("name_")),
  );
  return {
    ...localizedNames,
    name: row.name,
    icon: row.icon,
    rarity: row.rarity,
    tier: row.tier,
    ...(row.augmentId ? { augmentId: row.augmentId } : {}),
  };
}

export function buildPatchEntityIndex(catalogs: {
  champions?: CatalogRow[];
  items?: CatalogRow[];
  augments?: CatalogRow[];
}): PatchEntityIndex {
  const index: PatchEntityIndex = { champion: new Map(), item: new Map(), augment: new Map() };
  for (const row of catalogs.champions ?? []) {
    if (row.slug) index.champion.set(row.slug, pick(row));
  }
  for (const row of catalogs.items ?? []) {
    // Diff rows reference items by id (href) or only by English name.
    if (row.id !== undefined) index.item.set(`id:${row.id}`, pick(row));
    if (row.name && !index.item.has(`name:${row.name}`)) index.item.set(`name:${row.name}`, pick(row));
  }
  for (const row of catalogs.augments ?? []) {
    if (row.slug) index.augment.set(row.slug, pick(row));
  }
  return index;
}

export interface EntityLookup {
  type: string;
  slug?: string;
  name?: string;
  href?: string;
  canonicalId?: string;
}

export function lookupPatchEntity(
  index: PatchEntityIndex | null | undefined,
  entity: EntityLookup,
): PatchEntityInfo | null {
  if (!index) return null;
  if (entity.type === "champion" && entity.slug) return index.champion.get(entity.slug) ?? null;
  if (entity.type === "augment" && entity.slug) return index.augment.get(entity.slug) ?? null;
  if (entity.type === "item") {
    const id = entity.href?.match(/\/items\/(\d+)$/)?.[1] ?? entity.canonicalId;
    return (
      (id ? index.item.get(`id:${id}`) : undefined) ??
      (entity.name ? index.item.get(`name:${entity.name}`) : undefined) ??
      null
    );
  }
  return null;
}

// Row name maps are keyed by patch locale (zh-tw) or, in older rows, by site
// locale (zh-TW); a zh-TW row may borrow the zh-CN name.
function rowLocaleKeys(locale: string): string[] {
  if (locale === "en") return ["en"];
  return patchLocaleChain(locale)
    .filter((key) => key !== "en")
    .flatMap((key) => [key, siteLocaleFor(key)])
    .filter((key): key is string => Boolean(key));
}

/**
 * Display name for a patch row's entity: the catalog's localized name when it
 * has one for this locale, else the row's localized name, else English.
 */
export function patchEntityName(
  info: PatchEntityInfo | null,
  rowNames: Record<string, string | undefined> | undefined,
  englishName: string,
  locale: string,
): string {
  if (info) {
    const name = localizedName(info, locale);
    if (locale === "en" || name !== info.name) return name;
  }
  for (const key of rowLocaleKeys(locale)) {
    const name = rowNames?.[key];
    // CDragon fills untranslated slots with the English name; skip those.
    if (name && (locale === "en" || name !== englishName)) return name;
  }
  return info?.name || englishName;
}

export function refLookup(ref: PatchEntityRef): EntityLookup {
  return { type: ref.type, slug: ref.slug, name: ref.name, href: ref.href };
}
