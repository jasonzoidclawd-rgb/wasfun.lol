import {
  TIER_CLASS,
  formatChance,
  formatRate,
  localizedPending,
  localizedPickRateLabel,
  localizedRerollLabel,
  localizedSwapLabel,
  localizedWinRateLabel,
  type TierLetter,
} from "../model/presentation";
import { pickPickRate, pickWinRate, type AugmentRate, type RerollOdds } from "../model/reroll";
import { directionOf, type Direction, type SwapChange } from "../model/swap";

/** A reroll just put this card where another was: what to show for it. */
export interface BadgeSwap {
  /** The replaced card's tier, rolled out of the frame. */
  fromTier: TierLetter | null;
  change: SwapChange | null;
}

/** The site's change arrow: a triangle up (green) or down (red), or a bar when flat, then the points. */
function Change({ direction, points, className }: { direction: Direction; points: number | null; className: string }) {
  return (
    <span className={`chg ${direction} ${className}`}>
      <span className="glyph" aria-hidden="true" />
      {points !== null && <span className="points">{Math.abs(points).toFixed(1)}</span>}
    </span>
  );
}

/**
 * One card's badge: the tier in the site's grade frame and, when the
 * champion's rates are known, its win rate and pick rate at the pick on screen
 * (the all-picks figures when that pick has too few games), the way the
 * win rate has moved since the previous release, and on the best card of the
 * screen the chance a reroll beats it. A card with no grade yet (`tier` null)
 * gets a grey frame saying data is being collected. A card a reroll has just
 * brought pops in, rolls its letter over and says whether it beats the card it
 * replaced (`swap`).
 */
export function Badge({
  tier,
  rate,
  reroll,
  pick,
  swap,
  position,
}: {
  tier: TierLetter | null;
  rate: AugmentRate | null;
  reroll: RerollOdds | null;
  /** The augment pick on screen, 1 to 4, when known. */
  pick: number | null;
  swap?: BadgeSwap | null;
  position: { left: string; top: string };
}) {
  if (!tier) {
    const pending = localizedPending(navigator.language);
    return (
      <div className="badge pending" style={{ left: position.left, top: position.top }}>
        <div className="badge-frame">
          <span className="ring" aria-hidden="true" />
          <span className="face">
            <span className="badge-pending">{pending.word}</span>
          </span>
        </div>
        <div className="badge-stats">
          <span className="pending-note">{pending.note}</span>
        </div>
      </div>
    );
  }
  const shown = rate ? pickWinRate(rate, pick) : null;
  const shownPr = rate ? pickPickRate(rate, pick) : null;
  const trend = rate?.wrChange ?? null;
  return (
    <div
      className={`badge ${TIER_CLASS[tier]}${swap ? " swapped" : ""}`}
      style={{ left: position.left, top: position.top }}
    >
      <div className="badge-frame">
        <span className="ring" aria-hidden="true" />
        <span className="face">
          {swap?.fromTier && (
            <span className="badge-tier badge-tier-old" aria-hidden="true">
              {swap.fromTier}
            </span>
          )}
          <span className="badge-tier">{tier}</span>
        </span>
        {(tier === "S+" || tier === "S") && <span className="sheen" aria-hidden="true" />}
        {swap && <span className="flash" aria-hidden="true" />}
      </div>
      {trend !== null && <Change direction={directionOf(trend)} points={trend} className="badge-trend" />}
      {swap?.change && (
        <span className="badge-swap">
          <Change direction={swap.change.direction} points={swap.change.points} className="badge-swap-change" />
          <span className="badge-swap-label">{localizedSwapLabel(navigator.language)}</span>
        </span>
      )}
      {shown && (
        <div className="badge-stats">
          <span className="stat">
            <span className="stat-label">{localizedWinRateLabel(navigator.language, shown.pick)}</span>{" "}
            {formatRate(shown.wr)}
          </span>
          {shownPr && (
            <span className="stat pr">
              <span className="stat-label">{localizedPickRateLabel(navigator.language, shownPr.pick)}</span>{" "}
              {formatRate(shownPr.pr)}
            </span>
          )}
          {reroll && (
            <span className="stat reroll">
              <span className="stat-label">{localizedRerollLabel(navigator.language)}</span>{" "}
              {formatChance(reroll.up)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
