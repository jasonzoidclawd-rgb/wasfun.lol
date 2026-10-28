import { Fragment, useMemo } from "react";
import {
  buildPath,
  panelRows,
  parseChampSelectView,
  teamStrength,
  type BuildPath,
  type ChampionRow,
  type ChampionCatalog,
  type TeamStrength,
} from "../model/champSelect";
import { displayName } from "../model/names";
import {
  TIER_CLASS,
  badgeLocale,
  formatRate,
  localizedChampSelect,
  localizedItemSetLabels,
} from "../model/presentation";
import { NOTABLE_WR_MOVE, directionOf } from "../model/swap";
import { Change } from "../overlay/Badge";
import { makeChampionIdResolver } from "../overlay/engine";
import { useOverlayData, usePolledCommand } from "../overlay/hooks";
import { useChampionRates } from "../overlay/useChampionRates";
import { useChampionStrength } from "./useChampionStrength";
import "../overlay/overlay.css";
import "./champselect.css";

/**
 * Champion select in ARAM Mayhem, on the right of the League client where the
 * client leaves room: the player's champion with its build path, the bench
 * set against it (swap to a stronger one), and the strength of the player's
 * own team. A transparent, click-through window the app lays over the client
 * (champ_select_window.rs); it reads the client's champion select and the
 * site's numbers, and never the other team.
 */
export default function ChampSelectPanel() {
  const { data } = useOverlayData();
  const rawView = usePolledCommand<unknown>("get_champ_select_view", 1000);
  const view = useMemo(() => parseChampSelectView(rawView), [rawView]);
  const strength = useChampionStrength();
  const catalog = strength.status === "ready" ? strength.catalog : null;

  const locale = badgeLocale(navigator.language);
  const labels = localizedChampSelect(locale);
  const championById = useMemo(
    () => new Map((data?.champions ?? []).map((champion) => [Number(champion.id), champion])),
    [data],
  );
  const nameOf = (id: number) => {
    const champion = championById.get(id);
    return champion ? displayName(champion, locale) : (catalog?.byId.get(id)?.slug ?? String(id));
  };

  const resolveId = useMemo(() => (data ? makeChampionIdResolver(data) : null), [data]);
  const ownSlug = view?.own != null ? (resolveId?.(view.own) ?? catalog?.byId.get(view.own)?.slug ?? null) : null;
  const rates = useChampionRates(ownSlug);
  const build = rates.status === "ready" ? buildPath(rates.rates.builds, navigator.language) : null;

  if (!view) return <div className="cs-stage" />;
  const rows = panelRows(view, catalog);
  const team = teamStrength(view, catalog);

  return (
    <div className="cs-stage">
      <div className="cs-column">
        {rows.own && (
          <section className="cs-card">
            <h3>{labels.own}</h3>
            <ChampionLine row={rows.own} name={nameOf(rows.own.id)} withRate />
            {build && <BuildLines build={build} locale={navigator.language} title={labels.build} />}
          </section>
        )}
        {rows.bench.length > 0 && (
          <section className="cs-card">
            <h3>{labels.bench}</h3>
            {rows.bench.map((row) => (
              <ChampionLine key={row.id} row={row} name={nameOf(row.id)} />
            ))}
          </section>
        )}
        {team && <TeamLine team={team} title={labels.team} note={labels.teamNote} />}
        {strength.status === "failed" && (
          <p className="cs-warn">{labels.unavailable} ({failureCode(strength.error)})</p>
        )}
      </div>
    </div>
  );
}

/** "HTTP 429" when the backend gave a status, else a plain "offline". */
function failureCode(error: string): string {
  return /\bHTTP \d{3}\b/.exec(error)?.[0] ?? "offline";
}

function ChampionLine({ row, name, withRate = false }: { row: ChampionRow; name: string; withRate?: boolean }) {
  const { strength, gap } = row;
  return (
    <div className="cs-row">
      {strength ? (
        <span className={`cs-tier ${TIER_CLASS[strength.tier]}`}>{strength.tier}</span>
      ) : (
        <span className="cs-tier none">–</span>
      )}
      <span className="cs-name">{name}</span>
      {strength?.wr != null && <span className="cs-wr">{formatRate(strength.wr)}</span>}
      {withRate && strength?.pr != null && <span className="cs-pr">PR {formatRate(strength.pr)}</span>}
      {gap !== null && (
        <Change direction={directionOf(gap)} points={gap} quiet={Math.abs(gap) < NOTABLE_WR_MOVE} className="cs-gap" />
      )}
    </div>
  );
}

function TeamLine({ team, title, note }: { team: TeamStrength; title: string; note: string }) {
  return (
    <section className="cs-card">
      <h3>{title}</h3>
      <div className="cs-row">
        <span className="cs-team-wr">{formatRate(team.average)}</span>
        <Change direction={directionOf(team.edge)} points={team.edge} quiet={Math.abs(team.edge) < NOTABLE_WR_MOVE} className="cs-gap" />
        {team.known < team.total && (
          <span className="cs-pr">
            {team.known}/{team.total}
          </span>
        )}
      </div>
      <p className="cs-note">{note}</p>
    </section>
  );
}

function BuildLines({ build, locale, title }: { build: BuildPath; locale: string; title: string }) {
  const labels = localizedItemSetLabels(locale);
  const lines: Array<[string, string]> = [];
  if (build.start.length) lines.push([labels.start, build.start.join(" · ")]);
  if (build.boots) lines.push([labels.boots, build.boots]);
  lines.push([labels.core, build.core.join(" › ")]);
  if (build.later.length) lines.push([labels.later, build.later.join(" · ")]);
  return (
    <div className="cs-build">
      <h4>
        {title} · {build.name} <span className="cs-pr">{formatRate(build.wr)} WR</span>
      </h4>
      {lines.map(([label, text]) => (
        <Fragment key={label}>
          <span className="cs-label">{label}</span>
          <span className="cs-text">{text}</span>
        </Fragment>
      ))}
    </div>
  );
}

export type { ChampionCatalog };
