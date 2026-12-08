import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { MIN_BADGE_WIDTH, type BadgeRow as Row } from "./placement";

/**
 * How many of a badge's lower lines to fold away so the row fits above the
 * cards: 0 shows everything; 1 drops the other augments of the direction, 2
 * also its core items (a "most built" card's share its first line and stay),
 * 3 also the line with its shares, 4 everything below the grade and rates but
 * the reroll line. The lines least needed to choose go first.
 */
export const MAX_FOLD = 4;

/** One step of fitting: fold one more level while the row is taller than its room. */
export function nextFold(fold: number, height: number, room: number): number {
  return height > room && fold < MAX_FOLD ? fold + 1 : fold;
}

/**
 * Fully folded and still taller than its room (a very short window): how far to lower the row so its top stays
 * inside the window, over the cards' top rims, rather than cut off above it.
 */
export function overflowDrop(fold: number, height: number, room: number): number {
  return fold === MAX_FOLD ? Math.max(0, Math.ceil(height - room)) : 0;
}

/**
 * The badges of one pick screen, side by side in one strip over the cards:
 * each badge in its card's column, as wide as the card, all as tall as the
 * tallest so the grades and rates line up, standing on the line just above
 * the cards. When the strip would leave the top of the window (a small
 * window), lower lines fold away until it fits, measured in the real layout;
 * if even the grades and rates alone do not fit, the strip comes down over the
 * cards' top rims instead of leaving the window.
 * `fitKey` changes with what the badges say, which starts the fitting over.
 */
export function BadgeRow({ row, fitKey, children }: { row: Row; fitKey: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // A new window size starts the fitting over too.
  const key = `${fitKey}|${row.width}|${row.room}`;
  const [fit, setFit] = useState({ key, fold: 0, drop: 0 });
  const fold = fit.key === key ? fit.fold : 0;
  const drop = fit.key === key ? fit.drop : 0;
  useLayoutEffect(() => {
    const height = ref.current?.offsetHeight ?? 0;
    const next = nextFold(fold, height, row.room);
    const lower = next === fold ? overflowDrop(fold, height, row.room) : 0;
    if (next !== fold || lower !== drop || fit.key !== key) setFit({ key, fold: next, drop: lower });
  });
  const style: CSSProperties & Record<"--badge-w", string> = {
    left: `${row.left}px`,
    top: `${row.top + drop}px`,
    gridTemplateColumns: `repeat(${row.columns}, ${row.pitch}px)`,
    "--badge-w": `${row.width}px`,
  };
  return (
    <div
      ref={ref}
      className="badge-row"
      data-fold={fold}
      data-narrow={row.width < MIN_BADGE_WIDTH ? "" : undefined}
      style={style}
    >
      {children}
    </div>
  );
}
