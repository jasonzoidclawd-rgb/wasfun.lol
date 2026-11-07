import type { ReactNode } from "react";
import { localizedTeammates } from "../model/teammateLabels";
import type { TeammateRow } from "../model/teammates";
import "./teammates.css";

/**
 * The "本隊五人" table (owner decision 2026-11-07, after alunhex): each player
 * on the player's side with their champion, Riot ID, a 0–100 score from their
 * recent Mayhem games (model/teammates.ts), their last results as dots
 * (newest left), what the score rests on (their share of their side's damage
 * against their champions' average, KDA, how they build) and a label ranking
 * them within the team. Read on this computer only (teammates.rs); a player
 * who hides their name shows none.
 */
export function TeammateTable({
  rows,
  portrait,
  locale,
}: {
  rows: TeammateRow[];
  /** The champion's portrait, framed in its tier, as the rest of the panel draws it. */
  portrait: (championId: number, mine: boolean) => ReactNode;
  locale: string;
}) {
  const labels = localizedTeammates(locale);
  return (
    <div className="cs-mates">
      {rows.map(({ record, score, label, loading }) => (
        <div className={`cs-mate${record.isSelf ? " mine" : ""}`} key={record.cellId}>
          {portrait(record.championId, record.isSelf)}
          <div className="cs-mate-text">
            <span className="cs-mate-name">
              {record.isSelf && <span className="cs-mate-me">{labels.me}</span>}
              {record.hidden ? <span className="cs-mate-hidden">{labels.hidden}</span> : (record.name ?? "")}
            </span>
            <span className="cs-mate-line">
              {score ? (
                <>
                  <span className="cs-mate-score">{labels.score(score.score.toFixed(1), score.games)}</span>
                  <span className="cs-mate-dots" aria-hidden="true">
                    {score.recent.map((win, index) => (
                      <span key={index} className={win ? "w" : "l"} />
                    ))}
                  </span>
                </>
              ) : (
                <span className="cs-mate-none">{record.hidden ? "" : loading ? labels.loading : labels.fewGames}</span>
              )}
            </span>
          </div>
          {label !== null && <span className={`cs-mate-rank r${label}`}>{labels.ranks[label]}</span>}
          {score && (
            <span className="cs-mate-detail">
              {[
                score.share ? labels.share(score.share.player, score.share.champion) : null,
                labels.kda(score.kda.toFixed(1)),
                score.build !== null ? labels.builds[score.build] : null,
              ]
                .filter((part): part is string => part !== null)
                .join(labels.sep)}
            </span>
          )}
        </div>
      ))}
      <p className="cs-note">{labels.note}</p>
    </div>
  );
}
