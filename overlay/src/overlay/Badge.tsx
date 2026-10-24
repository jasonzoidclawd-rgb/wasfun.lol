import {
  TIER_CLASS,
  formatRate,
  localizedPending,
  localizedRerollLabel,
  localizedWinRateLabel,
  type TierLetter,
} from "../model/presentation";
import { pickWinRate, type AugmentRate, type RerollOdds } from "../model/reroll";

/**
 * One card's badge: the tier in the site's grade frame and, when the
 * champion's rates are known, its win rate at the pick on screen (the
 * all-picks average when that pick has too few games), and on the best card
 * of the screen the chance a reroll beats it. A card with no grade yet (`tier`
 * null) gets a grey frame saying data is being collected, or that the augment
 * is new this patch.
 */
export function Badge({
  tier,
  rate,
  reroll,
  pick,
  newThisPatch = false,
  position,
}: {
  tier: TierLetter | null;
  rate: AugmentRate | null;
  reroll: RerollOdds | null;
  /** The augment pick on screen, 1 to 4, when known. */
  pick: number | null;
  newThisPatch?: boolean;
  position: { left: string; top: string };
}) {
  if (!tier) {
    const pending = localizedPending(navigator.language, newThisPatch);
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
  return (
    <div className={`badge ${TIER_CLASS[tier]}`} style={{ left: position.left, top: position.top }}>
      <div className="badge-frame">
        <span className="ring" aria-hidden="true" />
        <span className="face">
          <span className="badge-tier">{tier}</span>
        </span>
        {(tier === "S+" || tier === "S") && <span className="sheen" aria-hidden="true" />}
      </div>
      {shown && (
        <div className="badge-stats">
          <span className="stat">
            <span className="stat-label">{localizedWinRateLabel(navigator.language, shown.pick)}</span>{" "}
            {formatRate(shown.wr)}
          </span>
          {reroll && (
            <span className="stat reroll">
              <span className="stat-label">{localizedRerollLabel(navigator.language)}</span>{" "}
              {Math.round(reroll.up * 100)}%
            </span>
          )}
        </div>
      )}
    </div>
  );
}
