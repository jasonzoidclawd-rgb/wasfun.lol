import type { PoolAugment } from "./scoring";

export interface DetectedAugmentText {
  text: string;
  region_index: number;
}

export interface MatchedAugmentCard {
  augment: PoolAugment;
  regionIndex: number;
  ocrText: string;
}

export interface GameflowCaptureGate {
  liveCaptureAllowed: boolean;
}

export type AugmentRound = 1 | 2 | 3 | 4;

/** Levels that unlock a selection screen, one per round. */
export const AUGMENT_LEVELS = [3, 7, 11, 15] as const;

/** Rounds unlocked at this level: one per threshold reached. */
export function unlockedRounds(level: number): number {
  return AUGMENT_LEVELS.filter((threshold) => level >= threshold).length;
}

/**
 * The round whose screen comes next, or null when every unlocked round has
 * been picked. In ARAM: Mayhem a screen unlocked while the shop is closed
 * waits until the champion is dead or back on the spawn platform, and several
 * unlocked screens are offered one after another in order (wiki). So the round
 * follows the picks already made, not the current level, and stays pending
 * after the player levels past its threshold.
 */
export function pendingRound(level: number, roundsCompleted: number): AugmentRound | null {
  return roundsCompleted < unlockedRounds(level) ? ((roundsCompleted + 1) as AugmentRound) : null;
}

/**
 * Record that `round` was picked. Idempotent: a confirmed pick and the screen
 * closing can both report the same round.
 */
export function completeRound(roundsCompleted: number, round: number): number {
  return Math.max(roundsCompleted, round);
}

/**
 * True when a full offer shares no card with the previous one. A reroll swaps
 * one card at a time, so a wholly different set is the next queued screen
 * shown straight after a pick (inferred).
 */
export function isNewOfferScreen(previous: readonly string[], next: readonly string[]): boolean {
  if (previous.length === 0 || next.length === 0) return false;
  return !next.some((slug) => previous.includes(slug));
}

/** Seconds after a respawn, or after game start, that the shop stays reachable (inferred). */
export const SHOP_WINDOW_SECONDS = 30;
export const GAME_START_SHOP_SECONDS = 90;

/**
 * Whether a pending screen can be on screen now: the shop opens while the
 * champion is dead and on the spawn platform after a respawn or at game
 * start. The Live Client API gives no position, so the platform is
 * approximated by a short window after respawn and after game start. OCR runs
 * only then, not for the whole time a round waits.
 */
export function shopLikelyOpen({
  isDead,
  gameTime,
  lastDeadAt,
}: {
  isDead: boolean;
  gameTime: number;
  lastDeadAt: number | null;
}): boolean {
  if (isDead || gameTime <= GAME_START_SHOP_SECONDS) return true;
  return lastDeadAt !== null && gameTime - lastDeadAt <= SHOP_WINDOW_SECONDS;
}

export function advanceOcrSelection(
  state: { hasSeenCards: boolean; emptyPasses: number },
  detectedCardCount: number,
) {
  if (detectedCardCount > 0) {
    return { hasSeenCards: true, emptyPasses: 0, shouldStop: false };
  }
  if (!state.hasSeenCards) {
    return { ...state, shouldStop: false };
  }

  const emptyPasses = state.emptyPasses + 1;
  return {
    hasSeenCards: true,
    emptyPasses,
    shouldStop: emptyPasses >= 2,
  };
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function isCjkText(value: string): boolean {
  return /^[\u3400-\u9fff:：]+$/.test(value);
}

function oneCharacterCjkMatch(
  cleaned: string,
  lookup: Map<string, PoolAugment>,
): PoolAugment | null {
  if (cleaned.length < 4 || !isCjkText(cleaned)) return null;

  let match: PoolAugment | null = null;
  for (const [name, aug] of lookup) {
    if (
      name.length === cleaned.length &&
      isCjkText(name) &&
      levenshtein(cleaned, name) === 1
    ) {
      if (match && match.slug !== aug.slug) return null;
      match = aug;
    }
  }

  return match;
}

export function addAugmentAliases(
  lookup: Map<string, PoolAugment>,
  augment: PoolAugment,
) {
  if (augment.slug !== "quest-steel-your-heart") return;
  lookup.set("任務:鋼鐵雄心", augment);
  lookup.set("任務：鋼鐵雄心", augment);
}

export function matchAugment(
  ocrText: string,
  lookup: Map<string, PoolAugment>,
): PoolAugment | null {
  if (!ocrText) return null;
  const cleaned = ocrText.replace(/\s/g, "");

  // Exact match
  const exact = lookup.get(cleaned);
  if (exact) return exact;

  // Substring match
  for (const [name, aug] of lookup) {
    if (cleaned.includes(name) || name.includes(cleaned)) return aug;
  }

  const cjkMatch = oneCharacterCjkMatch(cleaned, lookup);
  if (cjkMatch) return cjkMatch;

  // Levenshtein fuzzy match (threshold: 30% of shorter string length)
  let bestMatch: PoolAugment | null = null;
  let bestDist = Infinity;
  for (const [name, aug] of lookup) {
    const dist = levenshtein(cleaned, name);
    const threshold = Math.ceil(Math.min(cleaned.length, name.length) * 0.3);
    if (dist <= threshold && dist < bestDist) {
      bestDist = dist;
      bestMatch = aug;
    }
  }

  return bestMatch;
}

export function matchAugmentFrame(
  detected: DetectedAugmentText[],
  lookup: Map<string, PoolAugment>,
  matcher: (
    text: string,
    lookup: Map<string, PoolAugment>,
  ) => PoolAugment | null = matchAugment,
): MatchedAugmentCard[] {
  return detected
    .map((entry) => {
      const augment = matcher(entry.text, lookup);
      if (!augment) return null;
      return {
        augment,
        regionIndex: entry.region_index,
        ocrText: entry.text,
      };
    })
    .filter((entry): entry is MatchedAugmentCard => entry !== null)
    .sort((left, right) => left.regionIndex - right.regionIndex);
}

export function isCompleteThreeCardOffer(
  matchedCards: Array<{ augment: Pick<PoolAugment, "slug">; regionIndex: number }>,
): boolean {
  if (matchedCards.length !== 3) return false;
  const regions = new Set(matchedCards.map((card) => card.regionIndex));
  const slugs = new Set(matchedCards.map((card) => card.augment.slug));
  return (
    regions.size === 3 &&
    slugs.size === 3 &&
    [0, 1, 2].every((region) => regions.has(region))
  );
}

export function shouldRunOcrForGameflow(
  gameflow: GameflowCaptureGate | null | undefined,
): boolean {
  return gameflow?.liveCaptureAllowed === true;
}

export function shouldClearOcrStateForGameflow(
  gameflow: GameflowCaptureGate | null | undefined,
): boolean {
  return !shouldRunOcrForGameflow(gameflow);
}
