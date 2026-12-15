import {
  TIER_CLASS,
  formatChance,
  formatOneDecimal,
  formatRate,
  localizedDirectionLabels,
  localizedItemsLabel,
  localizedPairLabels,
  localizedPending,
  localizedPickRateLabel,
  localizedRerollLabel,
  localizedSwapLabel,
  localizedWinRateLabel,
  type TierLetter,
} from "../model/presentation";
import type { CSSProperties } from "react";
import type { CardDirection } from "../model/direction";
import type { IconAnswer } from "./clientIcons";
import type { BadgeMechanic, BadgeOdds, BadgeVerdict } from "./offerPanel";
import { useUiLocale } from "./uiLocale";
import { pickPickRate, pickWinRate, type AugmentRate, type RerollOdds } from "../model/reroll";
import {
  NOTABLE_PR_MOVE,
  NOTABLE_WR_MOVE,
  directionOf,
  type Direction,
  type SwapChange,
} from "../model/swap";

/** A reroll just put this card where another was: what to show for it. */
export interface BadgeSwap {
  /** The replaced card's tier, rolled out of the frame. */
  fromTier: TierLetter | null;
  change: SwapChange | null;
}

/**
 * The site's change arrow: a triangle up (green) or down (red), or a bar when
 * flat, then the points. `quiet` greys a move too small to read as a change.
 */
export function Change({
  direction,
  points,
  className,
  quiet = false,
}: {
  direction: Direction;
  points: number | null;
  className: string;
  quiet?: boolean;
}) {
  const locale = useUiLocale();
  return (
    <span className={`chg ${direction}${quiet ? " quiet" : ""} ${className}`}>
      <span className="glyph" aria-hidden="true" />
      {points !== null && <span className="points">{formatOneDecimal(Math.abs(points), locale)}</span>}
    </span>
  );
}

/**
 * A card's play direction as the badge draws it (model/direction.ts
 * CardDirection): its core as named items with their shop icons when the
 * client has answered, and the partners as augment names.
 */
export interface BadgeDirection extends Omit<CardDirection, "core" | "partners"> {
  core: { id: string; name: string; icon: IconAnswer }[];
  partners: string[];
}

/** A card pairs with one offered on an earlier screen: the partner's name and the pair's `vs`. */
export interface BadgeCombo {
  partner: string;
  vs: number | null;
}

/**
 * One card's badge: the tier in the site's grade frame and, when the
 * champion's rates are known, its win rate and pick rate at the pick on screen
 * (the all-picks figures when that pick has too few games), an all-picks figure
 * with the way it has moved since the previous release (in grey when small; the
 * site measures moves over all picks only, so a pick's own figure has no arrow),
 * and on the best card of the screen below S+ the chance a reroll beats it. A card with no grade yet (`tier` null)
 * gets a grey frame saying data is being collected. A card a reroll has just
 * brought pops in, rolls its letter over and says whether it beats the card it
 * replaced (`swap`). A card that makes one of the champion's best augment
 * pairs with a card from an earlier screen names that partner, with how the
 * pair compares with the champion's other listed pairs (`combo`). A card
 * whose augment pays off some of the champion's items names them (`items`),
 * so the player knows what to build before picking. A card the builds carry
 * a build for names that play direction and whether it stays on the one the
 * taken augments are on, how many of the games holding it built that way
 * against the champion's usual, the direction's core as icons and the other
 * augments leading there (`direction`); its core then stands in for the
 * items line, so a card never suggests two builds. On the owner's test only
 * (settings.rs `owner_preview`, a model for the patch played), the card's
 * combo odds from the offer model (offerPanel.ts pickBadgeOdds): the chance a
 * listed partner shows in the rounds left, or that it completes or has none,
 * and what rerolling it brings (`odds`).
 */
export function Badge({
  tier,
  rate,
  reroll,
  pick,
  swap,
  combo = null,
  odds = null,
  verdict = null,
  mechanic = null,
  items = null,
  direction = null,
  fresh = false,
  column,
}: {
  tier: TierLetter | null;
  rate: AugmentRate | null;
  reroll: RerollOdds | null;
  /** The augment pick on screen, 1 to 4, when known. */
  pick: number | null;
  swap?: BadgeSwap | null;
  combo?: BadgeCombo | null;
  /** The owner's combo odds for this card (owner preview only; model output, unverified). */
  odds?: BadgeOdds | null;
  /**
   * The owner's keep-or-reroll verdict for this card (owner preview only; offerPanel.ts badgeVerdict), with the
   * chance a reroll beats the best card and the cards that would on that card's badge.
   */
  verdict?: BadgeVerdict | null;
  /**
   * The owner's mechanic combo (owner preview only; model/mechanicTags.ts): the taken augments this card's text
   * works with, and why. A claim from the card text, not a win rate.
   */
  mechanic?: BadgeMechanic | null;
  /** The champion's items this augment pays off, best first, in the player's language. */
  items?: readonly string[] | null;
  /** The build family the games holding this augment built, and whether it is the player's (model/direction.ts). */
  direction?: BadgeDirection | null;
  /** The site marks this card as new this patch: with no grade, the frame says so instead of "collecting". */
  fresh?: boolean;
  /** The card's column in the row of badges (BadgeRow), from 1. */
  column: number;
}) {
  const locale = useUiLocale();
  if (!tier) {
    const pending = localizedPending(locale, fresh);
    return (
      <div className="badge pending" style={{ gridColumn: column }}>
        <div className="badge-head">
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
      </div>
    );
  }
  const shown = rate ? pickWinRate(rate, pick) : null;
  const shownPr = rate ? pickPickRate(rate, pick) : null;
  // The site measures moves over all picks only, so an arrow goes beside a number only when that number is the
  // all-picks one too; beside a round's own rate it would read as that round's move.
  const wrMove = shown?.pick === null ? (rate?.wrChange ?? null) : null;
  const strongOwn = odds?.strong ? odds : null;
  // The best card's badge carries the verdict's own reroll odds; what rerolling the card itself brings is moot there.
  const comboReroll = verdict?.beat ? null : (odds?.reroll ?? null);
  const strong = Boolean(strongOwn || combo);
  const prMove = shownPr?.pick === null ? (rate?.prChange ?? null) : null;
  return (
    <div
      className={`badge ${TIER_CLASS[tier]}${swap ? " swapped" : ""}${strong ? " combo-hit" : mechanic ? " mechanic-hit" : ""}`}
      style={{ gridColumn: column }}
    >
      <div className="badge-head">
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
        {swap?.change && (
          <span className="badge-swap">
            <Change direction={swap.change.direction} points={swap.change.points} className="badge-swap-change" />
            <span className="badge-swap-label">{localizedSwapLabel(locale)}</span>
          </span>
        )}
        {shown && (
          <div className="badge-stats">
            {shown && (
              <span className="stat stat-wr">
                <span className="stat-label">
                  {wrapBeforeMetric(localizedWinRateLabel(locale, shown.pick))}
                </span>{" "}
                <span className="stat-value">
                  {formatRate(shown.wr, locale)}
                  {wrMove !== null && (
                    <Change
                      direction={directionOf(wrMove)}
                      points={wrMove}
                      quiet={Math.abs(wrMove) < NOTABLE_WR_MOVE}
                      className="stat-change"
                    />
                  )}
                </span>
              </span>
            )}
            {shown && shownPr && (
              <span className="stat pr">
                <span className="stat-label">
                  {wrapBeforeMetric(localizedPickRateLabel(locale, shownPr.pick))}
                </span>{" "}
                <span className="stat-value">
                  {formatRate(shownPr.pr, locale)}
                  {prMove !== null && (
                    <Change
                      direction={directionOf(prMove)}
                      points={prMove}
                      quiet={Math.abs(prMove) < NOTABLE_PR_MOVE}
                      className="stat-change"
                    />
                  )}
                </span>
              </span>
            )}
          </div>
        )}
      </div>
      {((shown && reroll) || verdict || odds || combo || mechanic || direction || (items && items.length > 0)) && (
        // The reroll line first and across the whole badge (its label is long in most languages); it never folds,
        // nor do the owner's combo odds and their reroll share (their partners fold first). A strong combo (the card
        // pairs with one taken or offered earlier) comes first, never folds, and lights the badge's frame.
        <div className={`badge-stats badge-body${(shown && reroll) || odds || verdict || strong || mechanic ? " has-reroll" : ""}`}>
          {verdict && (
            <span className="stat combo-verdict">
              <span className="stat-label">{verdict.label}</span> <span className="stat-value">{verdict.value}</span>
            </span>
          )}
          {verdict?.beat && (
            <span className="stat combo-verdict-beat">
              <span className="stat-label">{verdict.beat.label}</span>{" "}
              <span className="stat-value">{verdict.beat.value}</span>
            </span>
          )}
          {verdict?.targets && (
            <span className="stat combo-verdict-targets">
              {verdict.targets.label} {verdict.targets.value}
            </span>
          )}
          {strongOwn ? (
            // A card that completes a listed pair with a taken augment (owner preview): first and loud.
            <span className="stat combo-odds combo-strong">
              <span className="stat-label">{strongOwn.label}</span> <span className="stat-value">{strongOwn.value}</span>
            </span>
          ) : (
            combo && (
              <span className="stat combo combo-strong">
                <span className="stat-label">{localizedPairLabels(locale).combo}</span>{" "}
                <span className="combo-partner">＋{combo.partner}</span>
                {combo.vs !== null && (
                  <Change
                    direction={directionOf(combo.vs)}
                    points={combo.vs}
                    quiet={Math.abs(combo.vs) < NOTABLE_WR_MOVE}
                    className="stat-change"
                  />
                )}
              </span>
            )
          )}
          {mechanic && (
            // The card's text works with an augment taken (owner preview): loud like a strong combo, its own colour.
            <>
              <span className="stat combo-odds combo-strong combo-mechanic">
                <span className="stat-label">{mechanic.label}</span> <span className="stat-value">{mechanic.value}</span>
              </span>
              <span className="stat combo-mechanic-why">{mechanic.reason}</span>
            </>
          )}
          {shown && reroll && (
            <span className="stat reroll">
              <span className="stat-label">{localizedRerollLabel(locale)}</span>{" "}
              <span className="stat-value">{formatChance(reroll.up, locale)}</span>
            </span>
          )}
          {odds && !strongOwn && (
            <span className="stat combo-odds">
              <span className="stat-label">{odds.label}</span> <span className="stat-value">{odds.value}</span>
            </span>
          )}
          {odds?.partners && <span className="stat combo-odds-partners">{odds.partners}</span>}
          {comboReroll && (
            <span className="stat combo-reroll">
              <span className="stat-label">{comboReroll.label}</span>{" "}
              <span className="stat-value">{comboReroll.value}</span>
            </span>
          )}
          {direction && <DirectionLines direction={direction} />}
          {items && items.length > 0 && !direction?.core.length && (
            <span className="stat items">
              <span className="stat-label">{localizedItemsLabel(locale)}</span>{" "}
              <span className="items-names">{items.join("・")}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A rate's label may take two lines in a narrow badge, breaking only before the metric: "Elección 2" over "WR",
 * never "Elección" over "2 WR".
 */
function wrapBeforeMetric(label: string): string {
  const at = label.lastIndexOf(" ");
  return at < 0 ? label : `${label.slice(0, at).replace(/ /g, "\u00a0")} ${label.slice(at + 1)}`;
}

/**
 * A direction's core items: their icons, then their names cut to the room left. The pair is never narrower than
 * the icons (`--items`, overlay.css), so where a line has no room for them they wrap together under its label.
 */
function CoreItems({ direction }: { direction: BadgeDirection }) {
  const style = { "--items": direction.core.length } as CSSProperties;
  return (
    <span className="direction-items" style={style}>
      {direction.core.map((item, index) => (
        <span key={`${item.id}-${index}`} className="direction-item" title={item.name}>
          {item.icon ? (
            <img src={item.icon} alt={item.name} draggable={false} />
          ) : (
            <span className="direction-initials">{item.name.slice(0, 2)}</span>
          )}
        </span>
      ))}
      <span className="direction-core-names">{direction.core.map((item) => item.name).join(direction.ordered ? " › " : " + ")}</span>
    </span>
  );
}

/** The direction block of a badge: name and mark, the shares that make the case, the core, the partners. */
function DirectionLines({ direction }: { direction: BadgeDirection }) {
  const locale = useUiLocale();
  const labels = localizedDirectionLabels(locale);
  const usual = direction.usual === null ? null : formatRate(direction.usual, locale);
  return (
    <>
      {direction.most ? (
        // No lean: what most of the card's games built (model/direction.ts). Label and items share one line, so the
        // items stay when the row folds (overlay.css); no name, mark or partners.
        <span className="stat direction-core most">
          <span className="stat-label">{labels.most}</span>
          <CoreItems direction={direction} />
        </span>
      ) : (
        <span className={`stat direction${direction.same === null ? "" : direction.same ? " same" : " other"}`}>
          <span className="stat-label">{labels.title}</span> <span className="direction-name">{direction.name}</span>
          {direction.same !== null && (
            <span className="direction-mark">{direction.same ? labels.same : labels.other}</span>
          )}
        </span>
      )}
      <span className="stat direction-why">{labels.why(formatRate(direction.share, locale), usual)}</span>
      {!direction.most && direction.core.length > 0 && (
        <span className="stat direction-core">
          <CoreItems direction={direction} />
        </span>
      )}
      {direction.partners.length > 0 && (
        <span className="stat direction-partners">
          <span className="stat-label">{labels.partners}</span>{" "}
          <span className="direction-partner-names">{direction.partners.join("・")}</span>
        </span>
      )}
    </>
  );
}
