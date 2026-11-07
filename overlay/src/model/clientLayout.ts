/**
 * Where the League client draws the parts of ARAM champion select that the
 * panel marks, as fractions of the client's window (the panel's window covers
 * exactly that area, champ_select_window.rs). The client keeps its 16:9 layout
 * at every window size, so fractions hold for 1024×576, 1280×720 and 1600×900.
 *
 * Measured 2026-11-07 from the owner's macOS screenshot of a 1024×576 client
 * (2048×1152 on screen) in champion select, with one player in the team:
 * - the bench strip: 10 slots of 79 px at a 94 px pitch, the first starting
 *   834 px from the screen's left edge, which is 562 px into the client;
 * - the team list: a single row 125 px tall, centred 470.5 px from the client's top.
 * Not yet seen with five players. The list is taken to stay centred on the
 * same line, with the same row height; check this against a full team.
 */

/** A point or box in fractions of the client's width (x, w) and height (y, h). */
export interface ClientBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const BENCH_SLOTS = 10;
const BENCH_FIRST_LEFT = 562 / 2048;
const BENCH_PITCH = 94 / 2048;
const BENCH_SIZE_W = 79 / 2048;
const BENCH_TOP = 16 / 1152;
const BENCH_SIZE_H = 79 / 1152;

/** The bench slot at `index` (0 = leftmost); null past the strip's 10 slots. */
export function benchSlot(index: number): ClientBox | null {
  if (!Number.isInteger(index) || index < 0 || index >= BENCH_SLOTS) return null;
  return { x: BENCH_FIRST_LEFT + index * BENCH_PITCH, y: BENCH_TOP, w: BENCH_SIZE_W, h: BENCH_SIZE_H };
}

const TEAM_CENTRE = 470.5 / 1152;
const TEAM_ROW_H = 125 / 1152;
/** Where the champion and player names start in a row, right of the portrait. */
const TEAM_TEXT_LEFT = 205 / 2048;
/** Where the row's separator lines end, before the splash art's ring. */
const TEAM_ROW_RIGHT = 500 / 2048;

/** The row of the player in team position `index` of `count`, top to bottom in cell order. */
export function teamRow(index: number, count: number): ClientBox | null {
  if (!Number.isInteger(index) || !Number.isInteger(count) || count < 1 || count > 5 || index < 0 || index >= count) {
    return null;
  }
  const centre = TEAM_CENTRE + (index - (count - 1) / 2) * TEAM_ROW_H;
  return { x: TEAM_TEXT_LEFT, y: centre - TEAM_ROW_H / 2, w: TEAM_ROW_RIGHT - TEAM_TEXT_LEFT, h: TEAM_ROW_H };
}

/** Space between a row's separator lines and the mark drawn beside them. */
const TEAM_MARK_GAP = 12 / 2048;
const TEAM_MARK_W = 520 / 2048;

/**
 * Beside the row of the player in team position `index` of `count`: right of
 * the separator lines, over the edge of the splash art, at the row's height.
 * The names fill the row itself, and a mark in the row hid them once its text
 * was large enough to read (owner, 2026-11-07).
 */
export function teamMark(index: number, count: number): ClientBox | null {
  const row = teamRow(index, count);
  if (!row) return null;
  return { x: TEAM_ROW_RIGHT + TEAM_MARK_GAP, y: row.y, w: TEAM_MARK_W, h: row.h };
}

/** A box as CSS percentages, for an element placed in the panel's full-window stage. */
export function boxStyle(box: ClientBox): { left: string; top: string; width: string; height: string } {
  const pct = (value: number) => `${(value * 100).toFixed(3)}%`;
  return { left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) };
}
