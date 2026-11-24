/**
 * What each hand-written key point rests on (owner decision 2026-11-24: bind
 * the key points to Riot's own data, and say what changed and what it does to
 * us). A point names the Riot values it uses (CommunityDragon's augment
 * `values` / `formulas`, the numbers the client computes from), the fragments
 * of Riot's English tooltip it restates, and the LoL Wiki sentences it relies
 * on for what Riot's data does not say. The point shows while every one of
 * them still holds; when one moves, only that point is hidden, and the drift
 * report (scripts/guide_drift.ts) says which value moved and which point it hid.
 */

/** "values:GoldValue" or "formulas:CritChance.0.Number", as CommunityDragon's augment fields name them. */
export type RiotKey = `values:${string}` | `formulas:${string}`;

export type PointBasis = {
  riot?: Record<RiotKey, number>;
  /** fragments of Riot's English tooltip, verbatim */
  tooltip?: string[];
  /** sentences or fragments of the English LoL Wiki text, verbatim */
  wiki?: string[];
};

/** Riot's own augment record, as CommunityDragon publishes it (data/internal/cdragon-augment-latest.json). */
export type RiotAugmentFields = {
  tooltip?: string;
  values?: Record<string, number | string>;
  formulas?: Record<string, number | string>;
};

export type BasisContext = { wiki: string | null | undefined; riot: RiotAugmentFields | null | undefined };

export type BasisFailure =
  | { kind: "riot"; key: RiotKey; was: number; now: number | null }
  | { kind: "tooltip" | "wiki"; missing: string };

/** The current number behind a key, or null when Riot's record no longer has it. */
export function riotValue(riot: RiotAugmentFields | null | undefined, key: RiotKey): number | null {
  const colon = key.indexOf(":");
  const table = key.slice(0, colon) === "values" ? riot?.values : riot?.formulas;
  const value = table?.[key.slice(colon + 1)];
  return typeof value === "number" ? value : null;
}

// float noise from the game files (0.09 stored as 0.0900000035) is not a change
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/** Everything a point rests on that no longer holds; empty while the point is current. */
export function basisFailures(basis: PointBasis, ctx: BasisContext): BasisFailure[] {
  const out: BasisFailure[] = [];
  for (const [key, was] of Object.entries(basis.riot ?? {}) as [RiotKey, number][]) {
    const now = riotValue(ctx.riot, key);
    if (now == null || !same(now, was)) out.push({ kind: "riot", key, was, now });
  }
  for (const missing of basis.tooltip ?? []) if (!ctx.riot?.tooltip?.includes(missing)) out.push({ kind: "tooltip", missing });
  for (const missing of basis.wiki ?? []) if (!ctx.wiki?.includes(missing)) out.push({ kind: "wiki", missing });
  return out;
}
