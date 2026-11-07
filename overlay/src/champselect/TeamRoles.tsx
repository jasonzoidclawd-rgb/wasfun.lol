import { localizedTeamRoles } from "../model/teamRoleLabels";
import { BAR_CAP, type TeamComposition } from "../model/teamRoles";
import "./teamroles.css";

/** "+25%", "−32%", "0%". */
export function formatVs(vs: number): string {
  if (vs > 0) return `+${vs}%`;
  if (vs < 0) return `−${Math.abs(vs)}%`;
  return "0%";
}

/**
 * What the player's team brings, under its portraits: damage soaked, damage,
 * healing and shields, and crowd control, each a bar from an average team's
 * mark (the middle) towards more or less, with the measure the team is short
 * of called out; then the team's damage by type. Champions only: it reads the
 * five champions the client shows, never the players.
 */
export function TeamRoles({ composition, locale }: { composition: TeamComposition; locale: string }) {
  const labels = localizedTeamRoles(locale);
  const { lines, mix, known, total } = composition;
  return (
    <div className="cs-roles">
      {lines.map((line) => {
        const width = (Math.min(Math.abs(line.vs), BAR_CAP) / BAR_CAP) * 50;
        const side = line.vs >= 0 ? "up" : "down";
        return (
          <div className={`cs-role${line.lacking ? " lacking" : ""}`} key={line.key}>
            <span className="cs-role-name">{labels.roles[line.key]}</span>
            <span className="cs-role-bar" aria-hidden="true">
              <span className={`cs-role-fill ${side}`} style={{ width: `${width}%` }} />
            </span>
            <span className="cs-role-vs">{formatVs(line.vs)}</span>
            {line.lacking && <span className="cs-role-low">{labels.lacking}</span>}
          </div>
        );
      })}
      {mix && (
        <div className="cs-mix">
          <span className="cs-mix-bar" aria-hidden="true">
            <span className="cs-mix-physical" style={{ width: `${mix.physical}%` }} />
            <span className="cs-mix-magic" style={{ width: `${mix.magic}%` }} />
            <span className="cs-mix-true" style={{ width: `${mix.true}%` }} />
          </span>
          <span className="cs-mix-text">
            {labels.physical} {mix.physical}% · {labels.magic} {mix.magic}% · {labels.true} {mix.true}%
          </span>
        </div>
      )}
      <p className="cs-note">
        {labels.note}
        {known < total && ` (${known}/${total})`}
      </p>
    </div>
  );
}
