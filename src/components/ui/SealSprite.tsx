/**
 * The Donate mascot: an original pixel harp seal pup, seen from the front,
 * round as a rice cake, hugging a blue mug with a heart on it; its tail
 * fluke sticks up behind. Drawn on a 52 x 36 grid, so one grid pixel is 1 to
 * 1.5 screen pixels at the sizes the site uses (52 to 78 px wide): fine
 * enough for round outlines and a shine in the eyes, still pixel art.
 *
 * Plain SVG rects (crisp edges), animated by CSS in globals.css (`.seal-*`):
 * the top of the head sinks two pixels and back like slow breathing, a blink,
 * a tail wag and a small heart now and then. When the element with
 * `seal-host` around it is hovered, focused or carries `data-happy`, the eyes
 * turn into happy arcs, the tail wags fast and hearts keep coming.
 * Motion stops under prefers-reduced-motion. No image request, no script.
 */

// One character per pixel; "." is empty. Eyes and tail are separate layers.
const BODY = [
  "................OOOOOOOOOOO.........................",
  ".............OOOWWWWWWWWWWWOOO......................",
  "...........OOWWWWWWWWWWWWWWWWWOO....................",
  ".........OOWWWWWWWWWWWWWWWWWWWWWOO..................",
  "........OWWLLLLLWWWWWWWWWWWWWWWWWWO.................",
  ".......OWWLLLWWWWWWWWWWWWWWWWWWWWWWO................",
  "......OWWLLWWWWWWWWWWWWWWWWWWWWWWWWWO...............",
  ".....OWWWLWWWWWWWWWWWWWWWWWWWWWWWWWWSO..............",
  "....OWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWSO.............",
  "....OWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWSO.............",
  "...OWWWWWWWWEEWWWWWWWWWWWWWWWWEEWWWWWSSO............",
  "...OWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWSO............",
  "...OWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWSO............",
  "..OWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWSSO...........",
  "..OWWWWWWWWWWWWWWWWWNNNNWWWWWWWWWWWWWWSSO...........",
  "..OWWWWWWWWWWWWWWWWWWNNWWWWWWWWWWWWWWWSSO...........",
  "..OWWWWWWWWWWWWWWWMWWMMWWMWWWWWWWWWWWWSSO...........",
  "..OWWWWWWWWWWWWWWWWMMWWMMWWWWWWWWWWWWWSSO...........",
  "..OWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWSO...........",
  "..OWWWPPPPWWWWWWWWWWWWWWWWWWWWWWWWPPPPWWO...........",
  ".OWWWPPPPPPWWWWUUUUUUUUUUUUUUWWWWPPPPPPWWO..........",
  ".OWWWWPPPPWWWWUTTTTTTTTTTTTTTUWWWWPPPPWWWSO.........",
  "OWWWWWWWWWWWWWUCCCCCCCCCCCCCCUUWWWWWWWWWWWSO........",
  "OWWWWWWWWWWWWWUBTBBBBBBBBBBBBUDUUWWWWWWWWWSO........",
  "OWWWWWWWWOOOWWUBTBRRBBBBRRBBDUUUDUWWWWWWWWSSO.......",
  "OSWWWWWOOWWWOOUBTRRRRBBRRRRBDUWWUDUWWWWWWWSSO.......",
  "OSSWWWOWWWWWWWUBBRRRRRRRRRRBDUWWWUUWWWWWWWSSO.......",
  ".OSSWWOWWWWWWWUBBRRRRRRRRRRBDUWWWUUWWWWWWWSSO.......",
  ".OSSSSOWWWWWWWUBBBRRRRRRRRBBDUWWUDUWWWWWWSSSO.......",
  "..OSSSSOOWWWOOUBBBBRRRRRRBBBDUUUDUWWWWWWWSSSO.......",
  "...OSSSSSOOOWWUBBBBBRRRRBBBDDUDUUSSWWWWWSSSO........",
  "....OOSSSSSSSSUBBBBBBRRBBBDDDUUSSSSSSSSSSSSO........",
  "......OOSSSSSSSUDDDDDDDDDDDDUSSSSSSSSSSSSSO.........",
  "........OOOSSSSSUUUUUUUUUUUUSSSSOOOSSSSSOO..........",
  "...........OOOOSSSSSSSSSSSSSOOOO...OOOOO............",
  "...............OOOOOOOOOOOOO........................",
];

/** A small layer: rows of pixels placed with their top-left corner at (x, y). */
type Layer = { x: number; y: number; rows: readonly string[] };

const EYE_OPEN = [".KKKK.", "KHHKKK", "KHHKKK", "KKKKKK", "KKKKHK", ".KKKK."];
const EYE_SHUT = ["K....K", ".KKKK."];
const EYE_HAPPY = ["..KK..", ".KKKK.", "KK..KK", "K....K"];
const EYES_OPEN: Layer[] = [{ x: 10, y: 12, rows: EYE_OPEN }, { x: 28, y: 12, rows: EYE_OPEN }];
const EYES_SHUT: Layer[] = [{ x: 10, y: 15, rows: EYE_SHUT }, { x: 28, y: 15, rows: EYE_SHUT }];
const EYES_HAPPY: Layer[] = [{ x: 10, y: 13, rows: EYE_HAPPY }, { x: 28, y: 13, rows: EYE_HAPPY }];

// The two-lobed tail fluke behind the body: two frames, the second leans right.
const TAIL_A: Layer[] = [{ x: 33, y: 7, rows: [".......OOOOO.OOOO.", "......OWWWWWOWWWWO", "......OWWWWWWWWWWO", "......OWWWWWWWWWWO", "......OWWWWWWWWWWO", "......OWWWWWWWWWO.", ".....OWWWWWWWWWO..", ".....OWWWWWWWWO...", "....OWWWWWWWWO....", "....OWWWWWWWWO....", "....OWWWWWWWO.....", "...OWWWWWWWWO.....", "...OWWWWWWWWO.....", "..OWWWWWWWWWO.....", "..OWWWWWWWWWO.....", "..OWWWWWWWWO......", ".OWWWWWWWWWO......", ".OWWWWWWWWWO......", "OWWWWWWWWWWO......", "OWWWWWWWWWWO......", "OOOOOOOOOOOO......"] }];
const TAIL_B: Layer[] = [{ x: 33, y: 7, rows: ["........OOOOO...OOO", "........OWWWWOOOWWO", ".......OWWWWWWWWWWO", "........OWWWWWWWWWO", ".......OWWWWWWWWWWO", ".......OWWWWWWWWWOO", "......OWWWWWWWWWO..", "......OWWWWWWWWO...", ".....OWWWWWWWWO....", ".....OWWWWWWWWO....", "....OWWWWWWWWO.....", "....OWWWWWWWWO.....", "...OWWWWWWWWWO.....", "...OWWWWWWWWO......", "...OWWWWWWWWO......", "..OWWWWWWWWWO......", "..OWWWWWWWWWO......", ".OWWWWWWWWWO.......", ".OWWWWWWWWWO.......", "OWWWWWWWWWWO.......", "OOOOOOOOOOOO......."] }];

// The heart that pops up between the head and the tail.
const HEART: Layer[] = [{ x: 38, y: 0, rows: [".RR..RR.", "RRRRRRRR", "RRRRRRRR", ".RRRRRR.", "..RRRR..", "...RR..."] }];

const PALETTE: Record<string, string> = {
  O: "#8a7a66", // outline (warm taupe, readable on the dark theme)
  W: "#fbf7ec", // cream fur
  L: "#ffffff", // fur highlight
  S: "#e9dfc8", // fur shade
  E: "#b8a88f", // the two brow dots of a harp seal pup
  K: "#1a1612", // eyes
  N: "#1a1612", // nose
  H: "#ffffff", // eye shine
  M: "#6e655a", // mouth
  P: "#ffb3c8", // blush
  R: "#ff5d8f", // hearts
  B: "#bfe2ff", // mug
  D: "#8fc4ee", // mug shade
  U: "#5a9fd4", // mug outline, rim line and handle
  T: "#ffffff", // mug rim
  C: "#7a4a2a", // coffee
};

export const SEAL_GRID = { width: BODY[0].length, height: BODY.length };

type Run = { x: number; y: number; w: number; fill: string };

/** Merge each row's same-colour pixels into one rect, so the SVG stays small. */
function runs(rows: readonly string[], dx = 0, dy = 0): Run[] {
  const out: Run[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let w = 1;
      while (row[x + w] === c) w++;
      if (c !== ".") out.push({ x: x + dx, y: y + dy, w, fill: PALETTE[c] });
      x += w;
    }
  });
  return out;
}

const layerRuns = (layers: Layer[]) => layers.flatMap((l) => runs(l.rows, l.x, l.y));

// Rows above this line are the top of the head: they sink two pixels to
// "breathe", covering the row below, while everything else stays put.
const CAP_END = 8;
const BODY_RUNS = runs(BODY);
const PARTS: Array<{ name: string; runs: Run[] }> = [
  { name: "seal-tail-a", runs: layerRuns(TAIL_A) },
  { name: "seal-tail-b", runs: layerRuns(TAIL_B) },
  { name: "seal-rest", runs: BODY_RUNS.filter((r) => r.y >= CAP_END) },
  { name: "seal-cap", runs: BODY_RUNS.filter((r) => r.y < CAP_END) },
  { name: "seal-eyes-open", runs: layerRuns(EYES_OPEN) },
  { name: "seal-eyes-shut", runs: layerRuns(EYES_SHUT) },
  { name: "seal-eyes-happy", runs: layerRuns(EYES_HAPPY) },
  { name: "seal-heart", runs: layerRuns(HEART) },
];

/** Size it with a width class (`w-[52px]`); the height follows the grid. */
export function SealSprite({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${SEAL_GRID.width} ${SEAL_GRID.height}`}
      shapeRendering="crispEdges"
      className={`seal-sprite block h-auto shrink-0 overflow-visible ${className}`}
    >
      <g className="seal-all">
        {PARTS.map((part) => (
          <g key={part.name} className={part.name}>
            {part.runs.map((r) => (
              <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}
