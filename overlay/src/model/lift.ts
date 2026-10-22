import type { AugmentRate } from "./reroll";

/**
 * How a card does against the champion's own average: ARAMKit's letter ranks
 * an augment within the champion, so the number beside it is the card's win
 * rate minus the champion's average at the same pick (Fable's design,
 * wasfun-overlay/2026-10-22-overlay-stats-and-builds-fable.md). A raw win rate
 * reads as "broken" on a below-average champion: an A card at 48%.
 */
export interface CardLift {
  /** Percentage points above (+) or below (−) the champion's own average. */
  lift: number;
  /** Fewer than 2,000 games behind the number: drawn with "≈". */
  thin: boolean;
  /** The all-picks number, because the pick on screen has too few games or is unknown. */
  allPicks: boolean;
}

/**
 * The card's lift at pick `pick` when that pick has enough games, else over
 * all picks; null when the site sent no average to compare with.
 */
export function cardLift(
  rate: AugmentRate,
  pick: number | null,
  baselines: Readonly<Record<string, number>>,
  championWr: number | null,
): CardLift | null {
  const key = pick === null ? null : String(pick);
  const forPick = key === null ? undefined : rate.picks[key];
  if (forPick !== undefined && key !== null) {
    const base = baselines[key] ?? baselines.all ?? championWr;
    if (base === undefined || base === null) return null;
    return { lift: round(forPick - base), thin: rate.pickConf?.[key] === "thin", allPicks: false };
  }
  const base = baselines.all ?? championWr;
  if (base === undefined || base === null) return null;
  return { lift: round(rate.wr - base), thin: rate.conf === "thin", allPicks: true };
}

const round = (value: number) => Math.round(value * 10) / 10;

/** The ± range of a lift from its games: about 1pp at 2,000+ games, 2.2pp below. */
const noise = (lift: CardLift) => (lift.thin ? 2.2 : 1.0);

/**
 * Whether the two best cards on screen are within each other's noise, so the
 * data cannot name a winner between them (true on about 40% of screens).
 */
export function screenTie(lifts: ReadonlyArray<CardLift | null>): boolean {
  const known = lifts.filter((lift): lift is CardLift => lift !== null).sort((a, b) => b.lift - a.lift);
  if (known.length < 2) return false;
  const [first, second] = known;
  return first.lift - second.lift < Math.hypot(noise(first), noise(second));
}

/** +2.1 → "+2.1", −1.6 → "−1.6", 0 → "0.0"; "≈" in front when thin. */
export function formatLift(lift: CardLift): string {
  const sign = lift.lift > 0 ? "+" : lift.lift < 0 ? "−" : "";
  return `${lift.thin ? "≈" : ""}${sign}${Math.abs(lift.lift).toFixed(1)}`;
}
