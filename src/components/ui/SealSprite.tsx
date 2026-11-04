/**
 * The Donate mascot: an original round, mochi-shaped pixel harp seal pup
 * (cream fur, big shiny eyes, blush, a tail fan) hugging a heart-shaped
 * coffee mug. Plain SVG rects (crisp edges), animated by CSS in globals.css
 * (`.seal-*`): a one-pixel bob, a blink every few seconds and pink sparkles.
 * Motion stops under prefers-reduced-motion. No image request, no script.
 */

// 40 x 32 grid. One character per pixel; "." is empty.
const BODY = [
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  "........................................",
  "................OOOOOOOOOO..............",
  ".............OOOWWWWWWWWWWOOO...........",
  "...........OOWWWWWWWWWWWWWWWWOO.........",
  ".........OOLLLWWWWWWWWWWWWWWWWWOO..OOO..",
  "........OWLLLWWWWWWWWWWWWWWWWWWWWO.OSSO.",
  ".......OWWWWWWWWWWWWWWWWWWWWWWWWWWOSSSO.",
  ".......OWWWWWWWWWWWWWWWWWWWWWWWWWWSSOO..",
  "......OWWWWWWWWWWWWWWWWWWWWWWWWWWWSO....",
  "......OWWWWWWWWWWWWWWWWWWWWWWWWWWWSO.O..",
  "......OWWWWWWWWWWWWWWWWWWWWWWWWWWWSSOSO.",
  ".....OWWWWWWWWWWWWWWWWWWWWWWWWWWWWSSSSO.",
  ".....OWWWWWWWWWKKWWWWWWWWWWWWWWWWWSSOOO.",
  "......OWWWWWWWWKKWWWWWWWWWWWWWWWWWSO....",
  "......OPPPWWWWMWWMWWWWWPPPWWWWWWWWSO....",
  "......OWWWWSWWWMMWWSWWWWWWWWWWWWWWSO....",
  "..OOO.OOOWWWSWWWWWWWSWWWWWWWWWSSSSO.....",
  ".OCCCOCCCOWWWWWWWWWWWWWWWWWWWWSSSSO.....",
  ".ORRRRRRROOOWWWWWWWWWWWWWWWWWWSSSO......",
  ".ORWWRRROSSSOSSSSSSSSSSSSSSSSSSOO.......",
  ".ORWRRRROSSOOSSSSSSSSSSSSSSSSOO.........",
  "..ORRRRROOO..OOOSSSSSSSSSSOOO...........",
  "...ORRRO........OOOOOOOOOO..............",
  "....ORO.................................",
  ".....O..................................",
  "........................................",
];

// Open eyes (drawn over BODY) and the curved shut eyes shown mid-blink.
const EYES_OPEN = [
  [10, 15, "K"], [11, 15, "K"], [9, 16, "K"], [10, 16, "H"],
  [11, 16, "K"], [12, 16, "K"], [9, 17, "K"], [10, 17, "K"],
  [11, 17, "K"], [12, 17, "K"], [10, 18, "K"], [11, 18, "K"],
  [21, 15, "K"], [22, 15, "K"], [20, 16, "K"], [21, 16, "H"],
  [22, 16, "K"], [23, 16, "K"], [20, 17, "K"], [21, 17, "K"],
  [22, 17, "K"], [23, 17, "K"], [21, 18, "K"], [22, 18, "K"],
] as const;
const EYES_SHUT = [
  [9, 17, "K"], [10, 18, "K"], [11, 18, "K"], [12, 17, "K"],
  [20, 17, "K"], [21, 18, "K"], [22, 18, "K"], [23, 17, "K"],
] as const;
// Little pink sparkles above the head: two frames that take turns.
const STEAM_A = [[12, 5], [26, 3], [31, 6]] as const;
const STEAM_B = [[14, 3], [24, 5], [33, 4]] as const;

const PALETTE: Record<string, string> = {
  O: "#5a5246", // outline
  W: "#fbf7ec", // cream fur
  L: "#ffffff", // fur highlight
  S: "#e9dfc8", // fur shade
  K: "#1a1612", // eyes and nose
  H: "#ffffff", // eye shine
  M: "#6e655a", // mouth
  P: "#ffb3c8", // blush
  R: "#ff5d8f", // heart mug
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

const BODY_RUNS = runs(BODY);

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
      <g className="seal-bob">
        {BODY_RUNS.map((r) => (
          <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
        ))}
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
            <rect key={`a${x}-${y}`} x={x} y={y} width={1} height={1} fill="#ffadc6" />
          ))}
        </g>
        <g className="seal-steam-b">
          {STEAM_B.map(([x, y]) => (
            <rect key={`b${x}-${y}`} x={x} y={y} width={1} height={1} fill="#ffadc6" />
          ))}
        </g>
      </g>
    </svg>
  );
}
