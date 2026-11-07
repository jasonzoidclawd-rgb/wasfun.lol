// What the player's team brings, from each champion's game averages
// (/api/overlay/champion-strength `roles`): damage absorbed, damage dealt,
// healing and shields on teammates, and crowd control, each set against an
// average team of the same size, plus the team's damage split by type. Pure.
// Champions only, never players: nothing here says how well anyone plays.

/** Per minute of game (champion-strength.ts `RoleRates`). */
export interface RoleRates {
  front: number;
  damage: number;
  support: number;
  cc: number;
}

/** Percent of damage to champions by type. */
export interface DamageMix {
  physical: number;
  magic: number;
  true: number;
}

export interface ChampionRoles extends RoleRates {
  mix: DamageMix | null;
  /** Gold per minute and (kills + assists) / deaths, the averages teammates' games are set against (teammates.ts). */
  gold?: number;
  kda?: number;
  /** Percent of its team's damage to champions the champion deals on average. */
  share?: number;
  /** Every finished item the site lists for the champion, and the ones its common builds use. */
  items?: { finished: number[]; common: number[] };
}

const itemList = (value: unknown): number[] | null =>
  Array.isArray(value) && value.every((id) => Number.isInteger(id) && id > 0) ? (value as number[]) : null;

function championItems(value: unknown): ChampionRoles["items"] | null {
  if (typeof value !== "object" || value === null) return null;
  const { finished, common } = value as Record<string, unknown>;
  const finishedIds = itemList(finished);
  const commonIds = itemList(common);
  return finishedIds && commonIds && finishedIds.length > 0 ? { finished: finishedIds, common: commonIds } : null;
}

export interface RoleCatalog {
  /** The pick-weighted average champion. */
  baseline: RoleRates;
  byId: ReadonlyMap<number, ChampionRoles>;
}

export const ROLE_KEYS = ["front", "damage", "support", "cc"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

const isRate = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isPercent = (value: unknown): value is number => isRate(value) && value <= 100;

function rates(value: unknown): RoleRates | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (!ROLE_KEYS.every((key) => isRate(row[key]))) return null;
  return { front: row.front as number, damage: row.damage as number, support: row.support as number, cc: row.cc as number };
}

function mix(value: unknown): DamageMix | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (!isPercent(row.physical) || !isPercent(row.magic) || !isPercent(row.true)) return null;
  return { physical: row.physical, magic: row.magic, true: row.true };
}

/** The roles in the site's champion-strength answer; null when it has none (an older site, or a provider without profiles). */
export function parseRoleCatalog(body: unknown): RoleCatalog | null {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;
  const baseline = rates(record.roleBaseline);
  if (!baseline || !Array.isArray(record.champions)) return null;
  const byId = new Map<number, ChampionRoles>();
  for (const row of record.champions) {
    if (typeof row !== "object" || row === null) continue;
    const { id, roles } = row as Record<string, unknown>;
    const championRates = rates(roles);
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || !championRates) continue;
    const extra = roles as Record<string, unknown>;
    byId.set(id, {
      ...championRates,
      mix: mix(extra.mix),
      ...(isRate(extra.gold) ? { gold: extra.gold } : {}),
      ...(isRate(extra.kda) ? { kda: extra.kda } : {}),
      ...(isRate(extra.share) && extra.share > 0 && extra.share <= 100 ? { share: extra.share } : {}),
      ...(championItems(extra.items) ? { items: championItems(extra.items)! } : {}),
    });
  }
  return byId.size > 0 ? { baseline, byId } : null;
}

/** Fewer champions with numbers than this and the team has no composition to show. */
export const MIN_KNOWN = 3;
/** A measure at least this far (percent) under an average team is called out as what the team lacks. */
export const LACKING_BELOW = -30;
/** The most a bar shows either way, percent. */
export const BAR_CAP = 100;

export interface RoleLine {
  key: RoleKey;
  /** Percent above (positive) or below an average team of the same size, whole. */
  vs: number;
  /** At or under LACKING_BELOW. */
  lacking: boolean;
}

export interface TeamComposition {
  lines: RoleLine[];
  /** The team's damage to champions by type, weighted by each champion's damage; null unless every counted champion has a split. */
  mix: DamageMix | null;
  /** Champions counted, of those on the team. */
  known: number;
  total: number;
}

/**
 * The team's composition: each measure summed over the champions with
 * numbers and set against that many average champions. Null with fewer than
 * MIN_KNOWN such champions, when a sum says little.
 */
export function teamComposition(team: readonly number[], catalog: RoleCatalog | null): TeamComposition | null {
  if (!catalog) return null;
  const known = team.map((id) => catalog.byId.get(id)).filter((roles): roles is ChampionRoles => roles !== undefined);
  if (known.length < MIN_KNOWN) return null;
  const lines = ROLE_KEYS.map((key): RoleLine => {
    const sum = known.reduce((total, roles) => total + roles[key], 0);
    const expected = catalog.baseline[key] * known.length;
    const vs = expected > 0 ? Math.round((sum / expected - 1) * 100) : 0;
    return { key, vs, lacking: vs <= LACKING_BELOW };
  });

  let teamMix: DamageMix | null = null;
  if (known.every((roles) => roles.mix !== null)) {
    const weight = known.reduce((total, roles) => total + roles.damage, 0);
    if (weight > 0) {
      const share = (type: keyof DamageMix) =>
        known.reduce((total, roles) => total + roles.damage * (roles.mix as DamageMix)[type], 0) / weight;
      const physical = Math.round(share("physical"));
      const magic = Math.round(share("magic"));
      teamMix = { physical, magic, true: Math.max(0, 100 - physical - magic) };
    }
  }
  return { lines, mix: teamMix, known: known.length, total: team.length };
}
