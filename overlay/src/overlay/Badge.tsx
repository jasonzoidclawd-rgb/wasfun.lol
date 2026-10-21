import {
  TIER_CLASS,
  formatChange,
  formatRate,
  localizedPending,
  localizedRerollLabel,
  type TierLetter,
} from "../model/presentation";
import type { AugmentRate, RerollOdds } from "../model/reroll";

/**
 * One card's badge: the tier in the site's grade frame and, when the
 * champion's rates are known, its win and pick rate and what a reroll of this
 * card would likely bring. A card with no grade yet (`tier` null) gets a grey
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
          {rate.pr !== null && (
            <span className="stat">
              <span className="stat-label">PR</span> {formatRate(rate.pr)}
            </span>
          )}
          {reroll && (
            <span className="stat reroll">
              <span className="stat-label">{localizedRerollLabel(navigator.language)}</span>{" "}
              {Math.round(reroll.better * 100)}%{" "}
              <span className={reroll.change > 0 ? "up" : reroll.change < 0 ? "down" : ""}>
                ({formatChange(reroll.change)})
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
