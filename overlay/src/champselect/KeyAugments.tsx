import { Fragment } from "react";
import { localizedKeyAugments } from "../model/keyAugmentLabels";
import type { PlayStyle } from "../model/keyAugments";
import { formatRate } from "../model/presentation";

/** One key augment as the panel lists it: its name, rates, why it is listed and its core items. */
export interface KeyAugmentLine {
  slug: string;
  name: string;
  wr: number;
  pr: number | null;
  why: "played" | "best";
  /** The core of the games that held it, in buy order, named in the player's language; empty without one. */
  core: { id: string; name: string }[];
}

/** "Play styles  Bruiser 62% · Tank 30%": the champion's build families with their share of its games. */
export function PlayStyles({ styles, locale }: { styles: PlayStyle[]; locale: string }) {
  if (styles.length === 0) return null;
  const labels = localizedKeyAugments(locale);
  return (
    <p className="cs-styles">
      <span className="cs-styles-label">{labels.styles}</span>
      {styles.map((style, index) => (
        <Fragment key={style.key}>
          {index > 0 && <span className="cs-styles-sep"> · </span>}
          <span className="cs-style">
            {style.name} <span className="cs-style-pr">{formatRate(style.pr)}</span>
          </span>
        </Fragment>
      ))}
    </p>
  );
}

/**
 * The champion's key augments (model/keyAugments.ts): each with the
 * champion's own win rate and pick rate with that one augment, whether it is
 * listed as most taken or as a top win rate, and the three core items of the
 * games that held it. Single augments, never pairs.
 */
export function KeyAugments({
  lines,
  icons,
  locale,
}: {
  lines: KeyAugmentLine[];
  icons: ReadonlyMap<string, string | null>;
  locale: string;
}) {
  if (lines.length === 0) return null;
  const labels = localizedKeyAugments(locale);
  return (
    <div className="cs-keys">
      <h4>
        {labels.title}
        <span className="cs-keys-note">{labels.note}</span>
      </h4>
      {lines.map((line) => (
        <div className="cs-key" key={line.slug}>
          <span className="cs-key-name">
            {line.name}
            <span className={`cs-key-why ${line.why}`}>{line.why === "played" ? labels.played : labels.best}</span>
          </span>
          <span className="cs-key-core">
            {line.core.map((item, index) => {
              const icon = icons.get(item.id) ?? null;
              return (
                <span className="bc-item small" title={item.name} key={`${item.id}-${index}`}>
                  {icon ? (
                    <img src={icon} alt={item.name} draggable={false} />
                  ) : (
                    <span className="bc-initials">{item.name.slice(0, 2)}</span>
                  )}
                </span>
              );
            })}
          </span>
          <span className="cs-key-wr">{formatRate(line.wr)}</span>
          <span className="cs-key-pr">{line.pr !== null ? `PR ${formatRate(line.pr)}` : ""}</span>
        </div>
      ))}
    </div>
  );
}
