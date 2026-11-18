import { boxStyle, benchSlot, teamMark } from "../model/clientLayout";
import type { ChampionRow } from "../model/champSelect";
import { formatOneDecimal, TIER_CLASS } from "../model/presentation";
import { NOTABLE_WR_MOVE, directionOf } from "../model/swap";
import { localizedTeammates } from "../model/teammateLabels";
import type { TeammateRow } from "../model/teammates";
import { Change } from "../overlay/Badge";
import "./teammates.css";

/**
 * Marks drawn on the League client's own champion select (owner decision
 * 2026-11-07, "貼在客戶端原位"), where the player already looks, rather than
 * in the panel: on each bench slot its champion's tier and how far its win
 * rate is above or below the player's own, the one worth swapping to ringed;
 * beside each row of the player's team, at the row's height, the player's
 * label, score and last results over what the score rests on. Where the
 * client draws those parts: model/clientLayout.ts.
 */
export function BenchMarks({
  order,
  rows,
  best,
}: {
  /** The bench champions in the client's order, left to right. */
  order: readonly number[];
  rows: readonly ChampionRow[];
  best: number | null;
}) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return (
    <>
      {order.map((id, index) => {
        const slot = benchSlot(index);
        const row = byId.get(id);
        if (!slot || !row) return null;
        const tier = row.strength?.tier ?? null;
        return (
          <div
            key={id}
            className={`cs-mark-bench${id === best ? " best" : ""}`}
            style={boxStyle(slot)}
            data-champion={id}
          >
            <span className={`cs-mark-tier ${tier ? TIER_CLASS[tier] : "none"}`}>{tier ?? "–"}</span>
            {row.gap !== null && (
              <Change
                direction={directionOf(row.gap)}
                points={row.gap}
                quiet={Math.abs(row.gap) < NOTABLE_WR_MOVE}
                className="cs-mark-gap"
              />
            )}
          </div>
        );
      })}
    </>
  );
}

export function MateMarks({ rows, locale }: { rows: readonly TeammateRow[]; locale: string }) {
  const labels = localizedTeammates(locale);
  return (
    <>
      {rows.map(({ record, score, label, loading }, index) => {
        const box = teamMark(index, rows.length);
        if (!box || record.hidden) return null;
        const detail = score
          ? [
              score.share ? labels.share(score.share.player, score.share.champion) : null,
              labels.kda(formatOneDecimal(score.kda, locale)),
              score.build !== null ? labels.builds[score.build] : null,
            ]
              .filter((part): part is string => part !== null)
              .join(labels.sep)
          : null;
        return (
          <div key={record.cellId} className={`cs-mark-mate${record.isSelf ? " mine" : ""}`} style={boxStyle(box)}>
            <span className="cs-mark-mate-card">
              <span className="cs-mark-mate-top">
                {label !== null && <span className={`cs-mate-rank r${label}`}>{labels.ranks[label]}</span>}
                {score ? (
                  <>
                    <span className="cs-mate-score">{labels.score(formatOneDecimal(score.score, locale), score.games)}</span>
                    <span className="cs-mate-dots" aria-hidden="true">
                      {score.recent.map((win, at) => (
                        <span key={at} className={win ? "w" : "l"} />
                      ))}
                    </span>
                  </>
                ) : (
                  <span className="cs-mate-none">{loading ? labels.loading : labels.fewGames}</span>
                )}
              </span>
              {detail && <span className="cs-mark-mate-detail">{detail}</span>}
            </span>
          </div>
        );
      })}
    </>
  );
}
