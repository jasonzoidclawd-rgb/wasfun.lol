/**
 * The Donate mascot: an original round, mochi-shaped pixel harp seal pup
 * lying down (big round head, low back, tail fluke), one flipper on a
 * coffee mug with a heart on it. Plain SVG rects (crisp edges), animated by CSS in globals.css
 * (`.seal-*`): the top of the head sinks one pixel and back, like slow
 * breathing, a blink every few seconds, rising steam and a heart that
 * floats up from the mug. The mug stays still.
 * Motion stops under prefers-reduced-motion. No image request, no script.
 */

// 40 x 32 grid. One character per pixel; "." is empty.
const BODY = [
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  "................OOOOOOOO................",
  ".............OOOWWWWWWWWOOO.............",
  "............OWWWWWWWWWWWWWWOO...........",
  "...........OWWLLWWWWWWWWWWWWWO..........",
  "..........OWWLWWWWWWWWWWWWWWWWO.........",
  "..........OWWWWWWWWWWWWWWWWWWWWO........",
  ".........OWWWWWWWWWWWWWWWWWWWWWWO.......",
  ".........OWWWWWWWWWWWWWWWWWWWWWWO.......",
  ".........OWWWWWWWWWWWWWWWWWWWWWWSO......",
  ".........OWWWWWWWWWWWWWWWWWWWWWWSO......",
  ".........OWWWWWWWWWWWWWWWWWWWWWWWSO.....",
  ".........OWWWWWWWWWWWWWWWWWWWWWWWSO.....",
  ".........OWWWWWWWWWWWWWWWWWWWWWWWWSO....",
  ".........OWWWWWWWWWWWWWWWWWWWWWWWWWSOOO.",
  ".........OWWWWWWWWWWWWWWWWWWWWWWWWWSSWWO",
  ".........OWWWWWWWWWWWWWWWWWWWWWWWWWSSWOO",
  "...OOOOOOOWPPPWWWWWKKWWWWWPPPWWWWWWSSO..",
  "..OCCCCCCCOPPPWWWWWWWWWWWWPPPWWWWWWSSWOO",
  ".OOLBBBBBBOOOOWWWMWMMWMWWWWWWWWWWWWSSWWO",
  "OBOLRRBRRBOWWWOWWWMWWMWWWWWWWWWWWWWSOOO.",
  "OBOLRRRRROWWWWOWWWWWWWWWWWWSSSSSSSSO....",
  "OBOBBRRRBOWWWWOSSSSSSSSSSSSSSSSSSOO.....",
  ".OOBBBRBBBOOOOOOOOOOOOOOOOOOOOOOO.......",
  "..OBBBBBBBO.............................",
  "..OBBBBBBBO.............................",
  "...OOOOOOO..............................",
  "........................................",
];

// Open eyes (drawn over BODY) and the curved shut eyes shown mid-blink.
const EYES_OPEN = [
  [13, 16, "K"], [14, 16, "K"], [15, 16, "K"], [12, 17, "K"],
  [13, 17, "H"], [14, 17, "H"], [15, 17, "K"], [16, 17, "K"],
  [12, 18, "K"], [13, 18, "H"], [14, 18, "H"], [15, 18, "K"],
  [16, 18, "K"], [12, 19, "K"], [13, 19, "K"], [14, 19, "K"],
  [15, 19, "H"], [16, 19, "K"], [13, 20, "K"], [14, 20, "K"],
  [15, 20, "K"], [24, 16, "K"], [25, 16, "K"], [26, 16, "K"],
  [23, 17, "K"], [24, 17, "H"], [25, 17, "H"], [26, 17, "K"],
  [27, 17, "K"], [23, 18, "K"], [24, 18, "H"], [25, 18, "H"],
  [26, 18, "K"], [27, 18, "K"], [23, 19, "K"], [24, 19, "K"],
  [25, 19, "K"], [26, 19, "H"], [27, 19, "K"], [24, 20, "K"],
  [25, 20, "K"], [26, 20, "K"],
] as const;
const EYES_SHUT = [
  [12, 18, "K"], [13, 19, "K"], [14, 19, "K"], [15, 19, "K"],
  [16, 18, "K"], [23, 18, "K"], [24, 19, "K"], [25, 19, "K"],
  [26, 19, "K"], [27, 18, "K"],
] as const;
// Steam over the mug: two frames that take turns.
const STEAM_A = [[5, 19], [6, 19], [4, 18], [5, 18], [4, 17], [5, 16], [6, 16], [6, 15], [5, 14]] as const;
const STEAM_B = [[4, 19], [5, 19], [5, 18], [6, 18], [6, 17], [5, 16], [4, 16], [4, 15], [5, 14]] as const;

// A little heart that floats up out of the steam now and then.
const HEART = [[3, 11], [4, 11], [6, 11], [7, 11], [3, 12], [4, 12], [5, 12], [6, 12], [7, 12], [4, 13], [5, 13], [6, 13], [5, 14]] as const;

const PALETTE: Record<string, string> = {
  O: "#8a7a66", // outline (warm taupe, readable on the dark theme)
  W: "#fbf7ec", // cream fur
  L: "#ffffff", // fur highlight
  S: "#e9dfc8", // fur shade
  K: "#1a1612", // eyes and nose
  H: "#ffffff", // eye shine
  M: "#6e655a", // mouth
  P: "#ffb3c8", // blush
  R: "#ff5d8f", // heart on the mug
  B: "#bfe2ff", // mug
  C: "#7a4a2a", // coffee
};

type Run = { x: number; y: number; w: number; fill: string };

/** Merge each row's same-colour pixels into one rect, so the SVG stays small. */
function runs(rows: readonly string[]): Run[] {
  const out: Run[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let w = 1;
      while (row[x + w] === c) w++;
      if (c !== ".") out.push({ x, y, w, fill: PALETTE[c] });
      x += w;
    }
  });
  return out;
}

// Rows above this line are the top of the head: they sink one pixel to
// "breathe", covering the row below, while everything else stays put.
const CAP_END = 13;
const BODY_RUNS = runs(BODY);
const CAP_RUNS = BODY_RUNS.filter((r) => r.y < CAP_END);
const REST_RUNS = BODY_RUNS.filter((r) => r.y >= CAP_END);

export function SealSprite({ width = 30 }: { width?: number }) {
  const height = (width * 32) / 40;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 32"
      width={width}
      height={height}
      shapeRendering="crispEdges"
      className="seal-sprite block overflow-visible"
    >
      <g>
        {REST_RUNS.map((r) => (
          <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
        ))}
        <g className="seal-breathe">
          {CAP_RUNS.map((r) => (
            <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
          ))}
        </g>
        <g className="seal-eyes-open">
          {EYES_OPEN.map(([x, y, c]) => (
            <rect key={`o${x}-${y}`} x={x} y={y} width={1} height={1} fill={PALETTE[c]} />
          ))}
        </g>
        <g className="seal-eyes-shut">
          {EYES_SHUT.map(([x, y, c]) => (
            <rect key={`s${x}-${y}`} x={x} y={y} width={1} height={1} fill={PALETTE[c]} />
          ))}
        </g>
        <g className="seal-steam-a">
          {STEAM_A.map(([x, y]) => (
            <rect key={`a${x}-${y}`} x={x} y={y} width={1} height={1} fill="#ffffff" />
          ))}
        </g>
        <g className="seal-heart">
          {HEART.map(([x, y]) => (
            <rect key={`h${x}-${y}`} x={x} y={y} width={1} height={1} fill={PALETTE.R} />
          ))}
        </g>
        <g className="seal-steam-b">
          {STEAM_B.map(([x, y]) => (
            <rect key={`b${x}-${y}`} x={x} y={y} width={1} height={1} fill="#ffffff" />
          ))}
        </g>
      </g>
    </svg>
  );
}
