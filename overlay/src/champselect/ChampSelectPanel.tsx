import { useMemo } from "react";
import { buildCard, cardItemIds, type BuildCard } from "../model/buildCard";
import {
  bestSwapId,
  panelRows,
  parseChampSelectView,
  teamRows,
  teamStrength,
  type ChampionRow,
  type ChampionCatalog,
  type PanelRows,
  type TeamStrength,
} from "../model/champSelect";
import { topPairs } from "../model/combos";
import { displayName } from "../model/names";
import {
  TIER_CLASS,
  badgeLocale,
  formatRate,
  localizedChampSelect,
  localizedPairLabels,
} from "../model/presentation";
import { NOTABLE_WR_MOVE, directionOf } from "../model/swap";
import { Change } from "../overlay/Badge";
import { BuildCardView } from "../overlay/BuildCard";
import { makeChampionIdResolver } from "../overlay/engine";
import { useOverlayData, usePolledCommand } from "../overlay/hooks";
import { useChampionRates } from "../overlay/useChampionRates";
import { useItemIcons } from "../overlay/useItemIcons";
import { useChampionIcons } from "./useChampionIcons";
import { useChampionStrength } from "./useChampionStrength";
import { teamComposition, type TeamComposition } from "../model/teamRoles";
import { TeamRoles } from "./TeamRoles";
import { parseTeammateRecords, teammateRows, type TeammateRow } from "../model/teammates";
import { TeammateTable } from "./TeammateTable";
import "../overlay/overlay.css";
import "./champselect.css";

/**
 * Champion select in ARAM Mayhem, on the right of the League client where the
 * client leaves room, in champion portraits: the player's champion with its
 * build card (overlay/BuildCard.tsx), the bench set against it (the one worth swapping to lit up), and
 * the player's own team with its average strength and what its champions
 * bring (TeamRoles.tsx). A transparent, click-through window the app lays over the client
 * (champ_select_window.rs); it reads the client's champion select and the
 * site's numbers, and never the other team.
 */
export default function ChampSelectPanel() {
  const { data } = useOverlayData();
  const rawView = usePolledCommand<unknown>("get_champ_select_view", 1000);
  const view = useMemo(() => parseChampSelectView(rawView), [rawView]);
  // The players on the player's side with their recent games (teammates.rs);
  // empty with the tray switch off. Read once per player, then from memory.
  const rawMates = usePolledCommand<unknown>("get_teammate_records", 3000, view !== null);
  const strength = useChampionStrength();
  const catalog = strength.status === "ready" ? strength.catalog : null;
  const roles = strength.status === "ready" ? strength.roles : null;
  const icons = useChampionIcons(view ? [...view.team, ...view.bench] : []);

  const locale = badgeLocale(navigator.language);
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
  const build = useMemo(
    () => (rates.status === "ready" ? buildCard(rates.rates.builds, navigator.language, null, null) : null),
    [rates],
  );
  const itemIcons = useItemIcons(build ? cardItemIds(build) : []);
  const augmentBySlug = useMemo(() => new Map((data?.augments ?? []).map((augment) => [augment.slug, augment])), [data]);
  const pairs: PairLine[] =
    rates.status === "ready"
      ? topPairs(rates.rates.pairs).map((pair) => ({
          ...pair,
          names: pair.augments.map((slug) => {
            const row = augmentBySlug.get(slug);
            const live = rates.rates.live.find((augment) => augment.slug === slug);
            return row ? displayName(row, locale) : (live?.names[0] ?? slug);
          }) as [string, string],
        }))
      : [];

  if (!view) return <div className="cs-stage" />;
  return (
    <PanelView
      rows={panelRows(view, catalog)}
      team={teamRows(view, catalog)}
      teamSum={teamStrength(view, catalog)}
      composition={teamComposition(view.team, roles)}
      mates={teammateRows(parseTeammateRecords(rawMates), roles)}
      own={view.own}
      build={build}
      shopSets={view.shopSets}
      pairs={pairs}
      icons={icons}
      itemIcons={itemIcons}
      nameOf={nameOf}
      locale={navigator.language}
      failure={strength.status === "failed" ? failureCode(strength.error) : null}
    />
  );
}

/** One of the champion's best augment pairs, its two augments named in the player's language. */
export interface PairLine {
  names: [string, string];
  wr: number;
  vs: number | null;
  mostPlayed: boolean;
}

export interface PanelViewProps {
  rows: PanelRows;
  team: ChampionRow[];
  teamSum: TeamStrength | null;
  /** What the team's champions bring, against an average team (none: no lines). */
  composition?: TeamComposition | null;
  /** The players on the player's side with their scores (none: the portraits alone). */
  mates?: TeammateRow[];
  own: number | null;
  build: BuildCard | null;
  /** The build sets the overlay put into the game's shop for this champion (none: not written). */
  shopSets?: string[];
  /** The champion's best augment pairs, best first (none: no section). */
  pairs?: PairLine[];
  icons: ReadonlyMap<number, string | null>;
  /** The build's item icons by item id (none: plain tiles). */
  itemIcons?: ReadonlyMap<string, string | null>;
  nameOf: (id: number) => string;
  locale: string;
  /** "HTTP 429" or "offline" when the site's numbers could not be fetched. */
  failure: string | null;
}

/** The panel from what it shows, apart from where it comes from. */
export function PanelView({
  rows,
  team,
  teamSum,
  composition = null,
  mates = [],
  own,
  build,
  shopSets = [],
  pairs = [],
  icons,
  itemIcons = new Map(),
  nameOf,
  locale,
  failure,
}: PanelViewProps) {
  const labels = localizedChampSelect(locale);
  const best = bestSwapId(rows.bench, NOTABLE_WR_MOVE);
  const portrait = (row: ChampionRow) => ({ row, name: nameOf(row.id), icon: icons.get(row.id) ?? null });

  return (
    <div className="cs-stage">
      <div className="cs-column">
        {rows.own && (
          <section className="cs-card">
            <h3>{labels.own}</h3>
            <OwnChampion {...portrait(rows.own)} />
            {build && <BuildCardView card={build} icons={itemIcons} locale={locale} className="cs-build" />}
            {shopSets.length > 0 && (
              <p className="cs-shop">
                <span className="cs-shop-mark" aria-hidden="true">
                  ✓
                </span>
                {labels.inShop}: {shopSets.join(" · ")}
              </p>
            )}
            {pairs.length > 0 && <PairLines pairs={pairs} locale={locale} />}
          </section>
        )}
        {rows.bench.length > 0 && (
          <section className="cs-card">
            <h3>{labels.bench}</h3>
            <div className="cs-grid">
              {rows.bench.map((row) => (
                <BenchTile key={row.id} {...portrait(row)} best={row.id === best} />
              ))}
            </div>
          </section>
        )}
        {team.length > 0 && (
          <TeamCard
            team={team}
            sum={teamSum}
            composition={composition}
            mates={mates}
            own={own}
            portrait={portrait}
            title={labels.team}
            note={labels.teamNote}
            locale={locale}
          />
        )}
        {failure && (
          <p className="cs-warn">
            {labels.unavailable} ({failure})
          </p>
        )}
      </div>
    </div>
  );
}

/** "HTTP 429" when the backend gave a status, else a plain "offline". */
function failureCode(error: string): string {
  return /\bHTTP \d{3}\b/.exec(error)?.[0] ?? "offline";
}

interface PortraitProps {
  row: ChampionRow;
  name: string;
  /** The client's portrait as a `data:` URL; null draws a plain tile with the name's first letters. */
  icon: string | null;
}

/** A champion's portrait framed in its tier's colour, with the tier letter in the corner. */
function Portrait({ row, name, icon, className = "" }: PortraitProps & { className?: string }) {
  const tier = row.strength?.tier ?? null;
  return (
    <span className={`cs-portrait ${tier ? TIER_CLASS[tier] : "none"} ${className}`} title={name}>
      {icon ? <img src={icon} alt={name} draggable={false} /> : <span className="cs-initials">{name.slice(0, 2)}</span>}
      <span className="cs-tier">{tier ?? "–"}</span>
    </span>
  );
}

function OwnChampion(props: PortraitProps) {
  const { strength } = props.row;
  return (
    <div className="cs-hero">
      <Portrait {...props} className="big" />
      <div className="cs-hero-text">
        <span className="cs-name">{props.name}</span>
        <span className="cs-hero-rates">
          {strength?.wr != null && <span className="cs-wr">{formatRate(strength.wr)}</span>}
          {strength?.pr != null && <span className="cs-pr">PR {formatRate(strength.pr)}</span>}
        </span>
      </div>
    </div>
  );
}

/** A bench champion: portrait, its win rate, and how far above or below the player's own champion it is. */
function BenchTile({ best, ...props }: PortraitProps & { best: boolean }) {
  const { strength, gap } = props.row;
  return (
    <div className={`cs-tile${best ? " best" : ""}`}>
      <Portrait {...props} />
      {gap !== null && (
        <Change direction={directionOf(gap)} points={gap} quiet={Math.abs(gap) < NOTABLE_WR_MOVE} className="cs-gap" />
      )}
      <span className="cs-tile-wr">{strength?.wr != null ? formatRate(strength.wr) : "–"}</span>
    </div>
  );
}

function TeamCard({
  team,
  sum,
  composition,
  mates,
  own,
  portrait,
  title,
  note,
  locale,
}: {
  team: ChampionRow[];
  sum: TeamStrength | null;
  composition: TeamComposition | null;
  mates: TeammateRow[];
  own: number | null;
  portrait: (row: ChampionRow) => PortraitProps;
  title: string;
  note: string;
  locale: string;
}) {
  const change = (edge: number) => (
    <Change direction={directionOf(edge)} points={edge} quiet={Math.abs(edge) < NOTABLE_WR_MOVE} className="cs-gap" />
  );
  if (mates.length > 0) {
    const rowOf = (championId: number) => team.find((row) => row.id === championId) ?? { id: championId, strength: null, gap: null };
    return (
      <section className="cs-card">
        <h3>{title}</h3>
        <TeammateTable
          rows={mates}
          portrait={(championId, mine) => (
            <Portrait {...portrait(rowOf(championId))} className={`small${mine ? " mine" : ""}`} />
          )}
          locale={locale}
        />
        {sum && (
          <div className="cs-team-line">
            <span className="cs-team-wr">{formatRate(sum.average)}</span>
            {change(sum.edge)}
            <span className="cs-note">{note}</span>
          </div>
        )}
        {composition && <TeamRoles composition={composition} locale={locale} />}
      </section>
    );
  }
  return (
    <section className="cs-card">
      <h3>{title}</h3>
      <div className="cs-team">
        <div className="cs-faces">
          {team.map((row) => (
            <Portrait key={row.id} {...portrait(row)} className={`small${row.id === own ? " mine" : ""}`} />
          ))}
        </div>
        {sum && (
          <div className="cs-team-sum">
            <span className="cs-team-wr">{formatRate(sum.average)}</span>
            <Change direction={directionOf(sum.edge)} points={sum.edge} quiet={Math.abs(sum.edge) < NOTABLE_WR_MOVE} className="cs-gap" />
          </div>
        )}
      </div>
      {sum && <p className="cs-note">{note}</p>}
      {composition && <TeamRoles composition={composition} locale={locale} />}
    </section>
  );
}

/**
 * The champion's best augment pairs, as on its page on the site: the two
 * augments, the pair's win rate and how it compares with the other listed
 * pairs (a pair's win rate only counts games long enough for both picks, so
 * it is compared with pairs, never with the champion).
 */
function PairLines({ pairs, locale }: { pairs: PairLine[]; locale: string }) {
  const labels = localizedPairLabels(locale);
  return (
    <div className="cs-pairs">
      <h4>{labels.title}</h4>
      {pairs.map((pair) => (
        <div className="cs-pair" key={pair.names.join("+")}>
          <span className="cs-text">
            {pair.names[0]} + {pair.names[1]}
            {pair.mostPlayed && <span className="cs-pair-most">{labels.mostPlayed}</span>}
          </span>
          <span className="cs-pair-wr">{formatRate(pair.wr)}</span>
          {pair.vs !== null ? (
            <Change
              direction={directionOf(pair.vs)}
              points={pair.vs}
              quiet={Math.abs(pair.vs) < NOTABLE_WR_MOVE}
              className="cs-gap"
            />
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}

export type { ChampionCatalog };
