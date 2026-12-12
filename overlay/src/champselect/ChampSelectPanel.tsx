import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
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
import { styleBuilds } from "../model/keyAugments";
import { nameLocale } from "../model/itemSet";
import { displayName } from "../model/names";
import {
  TIER_CLASS,
  badgeLocale,
  formatRate,
  localizedChampSelect,
} from "../model/presentation";
import { NOTABLE_WR_MOVE, directionOf } from "../model/swap";
import { Change } from "../overlay/Badge";
import { BuildCardView } from "../overlay/BuildCard";
import { makeChampionIdResolver } from "../overlay/engine";
import { useOverlayData, usePolledCommand } from "../overlay/hooks";
import { useChampionRates } from "../overlay/useChampionRates";
import { withheldRates } from "../model/reroll";
import { useItemIcons } from "../overlay/useItemIcons";
import { UiLocaleScope, uiLocaleOf, useUiLocale } from "../overlay/uiLocale";
import type { CardReading } from "../overlay/types";
import { useChampionIcons } from "./useChampionIcons";
import { useChampionStrength } from "./useChampionStrength";
import { teamComposition, type TeamComposition } from "../model/teamRoles";
import { TeamRoles } from "./TeamRoles";
import { parseTeammateRecords, teammateRows, type TeammateRow } from "../model/teammates";
import { localizedTeammates } from "../model/teammateLabels";
import { BenchMarks, MateMarks } from "./ClientMarks";
import { StyleBuilds, type StyleBuildLine } from "./KeyAugments";
import "../overlay/overlay.css";
import "./champselect.css";

/**
 * Champion select in ARAM Mayhem. On the client's own screen (ClientMarks.tsx,
 * owner decision 2026-11-07): each bench slot's tier and win-rate gap to the
 * player's champion, the one worth swapping to ringed, and each teammate's
 * label and score on their row. On the right, where the client leaves room,
 * in champion portraits: the player's champion with its build card
 * (overlay/BuildCard.tsx), and the team's average strength and what its
 * champions bring (TeamRoles.tsx). A transparent, click-through window the app
 * lays over the client (champ_select_window.rs); it reads the client's
 * champion select and the site's numbers, and never the other team.
 */
export default function ChampSelectPanel() {
  const { data } = useOverlayData();
  const rawView = usePolledCommand<unknown>("get_champ_select_view", 1000);
  const view = useMemo(() => parseChampSelectView(rawView), [rawView]);
  // The players on the player's side with their recent games (teammates.rs);
  // empty with the tray switch off. Read once per player, then from memory.
  // The site can withhold teammate scores from every installed app (WASFUN_TEAMMATE_SCORES=off).
  const rawMates = usePolledCommand<unknown>("get_teammate_records", 3000, view !== null && !data?.withheld?.teammateScores);
  const strength = useChampionStrength();
  const catalog = strength.status === "ready" ? strength.catalog : null;
  const roles = strength.status === "ready" ? strength.roles : null;
  const icons = useChampionIcons(view ? [...view.team, ...view.bench] : []);

  // Names, labels and numbers follow the client's language once it is known (overlay/uiLocale.tsx).
  const cardReading = usePolledCommand<CardReading>("get_card_reading", 10_000);
  const gameLanguage = cardReading?.game_language ?? null;
  const uiLocale = uiLocaleOf(gameLanguage, navigator.language);
  const locale = badgeLocale(uiLocale);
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
    () => (rates.status === "ready" ? buildCard(rates.rates.builds, uiLocale, null, null) : null),
    [rates, uiLocale],
  );
  const augmentBySlug = useMemo(() => new Map((data?.augments ?? []).map((augment) => [augment.slug, augment])), [data]);
  const builds = rates.status === "ready" ? rates.rates.builds : null;
  const styles: StyleBuildLine[] = useMemo(() => {
    if (rates.status !== "ready") return [];
    const { augments, live } = withheldRates(rates.rates, data?.withheld?.augmentStats === true);
    const language = nameLocale(uiLocale);
    const itemName = (id: string) => {
      const names = builds?.items[id]?.names;
      return names?.[language] ?? names?.en ?? id;
    };
    const augmentName = (slug: string) => {
      const row = augmentBySlug.get(slug);
      return row ? displayName(row, locale) : (live.find((a) => a.slug === slug)?.names[0] ?? slug);
    };
    return styleBuilds(augments, builds, language, new Set(live.map((augment) => augment.slug))).map((style) => ({
      key: style.key,
      name: style.name,
      pr: style.pr,
      core: style.core.map((id) => ({ id, name: itemName(id) })),
      coreWr: style.coreWr,
      augments: style.augments.map((augment) => ({ ...augment, name: augmentName(augment.slug) })),
    }));
  }, [rates, builds, augmentBySlug, locale, data]);
  const itemIcons = useItemIcons([...(build ? cardItemIds(build) : []), ...styles.flatMap((style) => style.core.map((item) => item.id))]);

  if (!view) return <div className="cs-stage" />;
  return (
    <UiLocaleScope gameLanguage={gameLanguage}>
      <PanelView
        rows={panelRows(view, catalog)}
        benchOrder={view.bench}
        team={teamRows(view, catalog)}
        teamSum={teamStrength(view, catalog)}
        composition={teamComposition(view.team, roles)}
        mates={teammateRows(parseTeammateRecords(rawMates), roles)}
        own={view.own}
        build={build}
        shopSets={view.shopSets}
        styles={styles}
        icons={icons}
        itemIcons={itemIcons}
        nameOf={nameOf}
        locale={uiLocale}
        failure={strength.status === "failed" ? failureCode(strength.error) : null}
      />
    </UiLocaleScope>
  );
}

export interface PanelViewProps {
  rows: PanelRows;
  /** The bench champions in the client's order, left to right, for the marks on its slots. */
  benchOrder?: readonly number[];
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
  /** The champion's top build by play style, most played first, with the augments that build each (none: no section). */
  styles?: StyleBuildLine[];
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
  benchOrder = [],
  team,
  teamSum,
  composition = null,
  mates = [],
  own,
  build,
  shopSets = [],
  styles = [],
  icons,
  itemIcons = new Map(),
  nameOf,
  locale,
  failure,
}: PanelViewProps) {
  const labels = localizedChampSelect(locale);
  const best = bestSwapId(rows.bench, NOTABLE_WR_MOVE);
  const portrait = (row: ChampionRow) => ({ row, name: nameOf(row.id), icon: icons.get(row.id) ?? null });
  const column = useRef<HTMLDivElement>(null);
  useFitColumn(column);

  return (
    <div className="cs-stage">
      <BenchMarks order={benchOrder} rows={rows.bench} best={best} />
      {mates.length > 0 && <MateMarks rows={mates} locale={locale} />}
      <div className="cs-column" ref={column}>
        {rows.own && (
          <section className="cs-card">
            <h3>{labels.own}</h3>
            <OwnChampion {...portrait(rows.own)} />
            {build && (
              <BuildCardView
                card={build}
                icons={itemIcons}
                locale={locale}
                className="cs-build"
                otherCores={styles.length === 0}
              />
            )}
            {shopSets.length > 0 && (
              <p className="cs-shop">
                <span className="cs-shop-mark" aria-hidden="true">
                  ✓
                </span>
                {labels.inShop}: {shopSets.join(" · ")}
              </p>
            )}
            <StyleBuilds lines={styles} icons={itemIcons} locale={locale} />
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

/** The smallest font the column shrinks to; under it the client's smallest window stops reading (owner, 2026-11-07). */
export const FIT_MIN_FONT_PX = 13;

/**
 * Shrinks the column's font, and so everything in it (all in em), until it
 * fits its height, but never under FIT_MIN_FONT_PX. The panel cannot scroll
 * (it is a click-through window), so without this a long champion card would
 * cut off the team card below it. Runs after each render, on resize and when
 * a card's height settles.
 */
function useFitColumn(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize);
      for (let step = 0; step < 4 && size > FIT_MIN_FONT_PX && el.scrollHeight > el.clientHeight + 1; step += 1) {
        size = Math.max(FIT_MIN_FONT_PX, Math.floor(size * (el.clientHeight / el.scrollHeight) * 10) / 10);
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    if (typeof ResizeObserver === "undefined" || !el.parentElement) return;
    const observer = new ResizeObserver(fit);
    // The stage for window resizes; the cards for content that settles after the render (icons loading).
    observer.observe(el.parentElement);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  });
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
  const locale = useUiLocale();
  return (
    <div className="cs-hero">
      <Portrait {...props} className="big" />
      <div className="cs-hero-text">
        <span className="cs-name">{props.name}</span>
        <span className="cs-hero-rates">
          {strength?.wr != null && <span className="cs-wr">{formatRate(strength.wr, locale)}</span>}
          {strength?.pr != null && <span className="cs-pr">PR {formatRate(strength.pr, locale)}</span>}
        </span>
      </div>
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
    // Each player's score and label sit on their row in the client (MateMarks):
    // the card keeps what is about the team as a whole.
    return (
      <section className="cs-card">
        <h3>{title}</h3>
        {sum && (
          <div className="cs-team-line">
            <span className="cs-team-wr">{formatRate(sum.average, locale)}</span>
            {change(sum.edge)}
            <span className="cs-note">{note}</span>
          </div>
        )}
        {composition && <TeamRoles composition={composition} locale={locale} />}
        <p className="cs-note">{localizedTeammates(locale).note}</p>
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
            <span className="cs-team-wr">{formatRate(sum.average, locale)}</span>
            <Change direction={directionOf(sum.edge)} points={sum.edge} quiet={Math.abs(sum.edge) < NOTABLE_WR_MOVE} className="cs-gap" />
          </div>
        )}
      </div>
      {sum && <p className="cs-note">{note}</p>}
      {composition && <TeamRoles composition={composition} locale={locale} />}
    </section>
  );
}

export type { ChampionCatalog };
