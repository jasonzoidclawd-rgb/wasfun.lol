import {
  TIER_CLASS,
  formatRate,
  localizedPending,
  localizedRerollLabel,
  type TierLetter,
} from "../model/presentation";
import type { AugmentRate, RerollOdds } from "../model/reroll";

/**
 * One card's badge: the tier in the site's grade frame and, when the
 * champion's rates are known, its win rate and the chance a reroll of this
 * card brings a better tier. A card with no grade yet (`tier` null) gets a grey
 * frame saying data is being collected.
 */
export function Badge({
  tier,
  rate,
  reroll,
  position,
}: {
  tier: TierLetter | null;
  rate: AugmentRate | null;
  reroll: RerollOdds | null;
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
  return (
    <div className={`badge ${TIER_CLASS[tier]}`} style={{ left: position.left, top: position.top }}>
      <div className="badge-frame">
        <span className="ring" aria-hidden="true" />
        <span className="face">
          <span className="badge-tier">{tier}</span>
        </span>
        {(tier === "S+" || tier === "S") && <span className="sheen" aria-hidden="true" />}
      </div>
      {rate && (
        <div className="badge-stats">
          <span className="stat">
            <span className="stat-label">WR</span> {formatRate(rate.wr)}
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
