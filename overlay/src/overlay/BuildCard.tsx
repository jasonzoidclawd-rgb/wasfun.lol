import { Fragment } from "react";
import type { BuildCard, CardItem } from "../model/buildCard";
import { formatGold, formatRate, localizedItemSetLabels } from "../model/presentation";
import "./buildcard.css";

/**
 * The champion's build as a card (model/buildCard.ts): the most played core
 * as item icons in buy order, then the starting items, boots and the items
 * bought after. In game the items the player holds are ticked, the next one
 * to buy is lit, and the card says whether the player's gold covers it. The
 * same card sits in the champion select panel without the game's part. Icons
 * come from the League client (useItemIcons); an item without one is a plain
 * tile with the name's first letters.
 *
 * `compact` is for the game once the whole build is in the game's own shop
 * (item_sets.rs): only the next item to buy and where the rest is, so the card
 * covers as little of the game as it can.
 */
export function BuildCardView({
  card,
  icons,
  locale,
  className = "",
  compact = false,
}: {
  card: BuildCard;
  icons: ReadonlyMap<string, string | null>;
  locale: string;
  className?: string;
  compact?: boolean;
}) {
  const labels = localizedItemSetLabels(locale);
  const nextId = card.next?.id ?? null;
  // The lit item is the first unheld copy of the next item's id.
  let litIndex = -1;
  if (nextId !== null) litIndex = card.core.findIndex((item) => !item.held && item.id === nextId);
  const tile = (item: CardItem, key: string, size: "big" | "small", lit = false) => (
    <Tile key={key} item={item} icon={icons.get(item.id) ?? null} size={size} lit={lit} />
  );
  const rows: Array<[string, string, CardItem[], number | null]> = [];
  if (card.start.length) rows.push(["start", labels.start, card.start, card.startWr]);
  if (card.boots) rows.push(["boots", labels.boots, [card.boots], null]);
  if (card.later.length) rows.push(["later", labels.later, card.later, null]);

  const nextLine = card.next && (
    <div className={`bc-next${card.next.affordable ? " can-buy" : ""}`}>
      <span className="bc-label">{labels.next}</span>
      <span className="bc-next-name">{card.next.name}</span>
      <span className="bc-next-gold">
        {card.next.cost !== null && <span className="bc-cost">{formatGold(card.next.cost, locale)}</span>}
        {card.next.affordable === true && <span className="bc-afford">{labels.canBuy}</span>}
        {card.next.affordable === false && card.next.short !== null && (
          <span className="bc-short">{labels.short(formatGold(card.next.short, locale))}</span>
        )}
      </span>
    </div>
  );
  const coreRow = (
    <div className="bc-core">
      {card.core.map((item, index) => (
        <Fragment key={`${item.id}-${index}`}>
          {index > 0 && (
            <span aria-hidden="true" className="bc-arrow">
              ›
            </span>
          )}
          {tile(item, `${item.id}-${index}`, "big", index === litIndex)}
        </Fragment>
      ))}
    </div>
  );

  if (compact) {
    // The next item when there is one, else the core, and where the rest is.
    return (
      <div className={`bc compact ${className}`}>
        {nextLine || coreRow}
        <span className="bc-shop">{labels.inShop}</span>
      </div>
    );
  }

  return (
    <div className={`bc ${className}`}>
      <div className="bc-head">
        <span className="bc-title">
          {labels.build} · {card.family}
        </span>
        <span className="bc-wr">{formatRate(card.wr)} WR</span>
        {card.mostPlayed && <span className="bc-most">{labels.mostBuilt}</span>}
      </div>
      {coreRow}
      {nextLine}
      {rows.length > 0 && (
        <div className="bc-rows">
          {rows.map(([key, label, items, wr]) => (
            <Fragment key={key}>
              <span className="bc-label">{label}</span>
              <span className="bc-row">
                {items.map((item, index) => tile(item, `${item.id}-${index}`, "small"))}
                <span className="bc-row-names">{items.map((item) => item.name).join(" · ")}</span>
                {wr !== null && <span className="bc-row-wr">{formatRate(wr)}</span>}
              </span>
            </Fragment>
          ))}
        </div>
      )}
      {card.cores.length > 0 && (
        <div className="bc-alt">
          <span className="bc-label">{labels.otherCores}</span>
          {card.cores.map((core, index) => (
            <span className="bc-row" key={`alt-${index}`}>
              {core.items.map((item, i) => tile(item, `alt-${index}-${item.id}-${i}`, "small"))}
              <span className="bc-row-names">{core.items.map((item) => item.name).join(" › ")}</span>
              <span className="bc-row-wr">{formatRate(core.wr)}</span>
              {core.mostPlayed && <span className="bc-most">{labels.mostBuilt}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** One item: its shop icon (or initials), ticked when held, lit when it is the next to buy. */
function Tile({ item, icon, size, lit }: { item: CardItem; icon: string | null; size: "big" | "small"; lit: boolean }) {
  const state = item.held ? " held" : lit ? " next" : "";
  return (
    <span className={`bc-item ${size}${state}`} title={item.name}>
      {icon ? <img src={icon} alt={item.name} draggable={false} /> : <span className="bc-initials">{item.name.slice(0, 2)}</span>}
      {item.held && (
        <span aria-hidden="true" className="bc-tick">
          ✓
        </span>
      )}
    </span>
  );
}
