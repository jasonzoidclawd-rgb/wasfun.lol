import { Fragment } from "react";
import { localizedKeyAugments } from "../model/keyAugmentLabels";
import { formatRate } from "../model/presentation";

/** One play style as the panel lists it (model/keyAugments.ts styleBuilds), named in the player's language. */
export interface StyleBuildLine {
  key: string;
  name: string;
  /** Share of the champion's games, percent. */
  pr: number;
  /** The style's most built core, in buy order; empty without one. */
  core: { id: string; name: string }[];
  /** That core's win rate, percent; null without one. */
  coreWr: number | null;
  /** The augments whose games built this style, most taken then the best by win rate, with the champion's win rate with each. */
  augments: { slug: string; name: string; wr: number; why: "played" | "best" }[];
}

/**
 * The champion's top build by play style: each style with its share of the
 * champion's games, its most built core and that core's win rate, then the
 * most taken augments whose games built that style and the best of the rest by
 * win rate (green). Single augments, never pairs.
 */
export function StyleBuilds({
  lines,
  icons,
  locale,
}: {
  lines: StyleBuildLine[];
  icons: ReadonlyMap<string, string | null>;
  locale: string;
}) {
  if (lines.length === 0) return null;
  const labels = localizedKeyAugments(locale);
  return (
    <div className="cs-keys">
      <h4>
        {labels.styles}
        <span className="cs-keys-note">{labels.note}</span>
      </h4>
      {lines.map((line) => (
        <div className="cs-key" key={line.key}>
          <span className="cs-key-name">
            {line.name} <span className="cs-style-pr">{formatRate(line.pr, locale)}</span>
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
          <span className="cs-key-wr">{line.coreWr !== null ? `${formatRate(line.coreWr, locale)} WR` : ""}</span>
          {line.augments.length > 0 && (
            <p className="cs-key-augs">
              <span className="cs-key-augs-mark" aria-hidden="true">
                ↳{" "}
              </span>
              {line.augments.map((augment, index) => (
                <Fragment key={augment.slug}>
                  {index > 0 && <span className="cs-styles-sep"> · </span>}
                  <span className={`cs-key-aug ${augment.why}`}>
                    {augment.name} <span className="cs-style-pr">{formatRate(augment.wr, locale)}</span>
                  </span>
                </Fragment>
              ))}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
