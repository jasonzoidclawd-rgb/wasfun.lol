/**
 * The Donate mascot: a round, fat pixel harp seal pup (big black eyes,
 * whisker dots, a two-lobed tail fan) hugging a heart-shaped coffee mug.
 * Plain SVG rects (crisp edges), animated by CSS in globals.css (`.seal-*`):
 * a two-step bob, a blink every few seconds and rising steam. Motion stops
 * under prefers-reduced-motion. No image request, no script.
 */

// 30 x 20 grid. One character per pixel; "." is empty.
const BODY = [
  "..............................",
  "..............................",
  "..........OOOOOOOOOO..........",
  "........OOWWWWWWWWWWOO........",
  ".......OWWWWWWWWWWWWWWO.......",
  "......OWWWWWWWWWWWWWWWWO..OOO.",
  ".....OWWWWWWWWWWWWWWWWWWO.OSO.",
  "....OWWWWWWWWWWWWWWWWWWWWOSO..",
  "....OWWWWWWWWWWWWWWWWWWWWSO...",
  "....OWWWWWWWWWWWWWWWWWWWWO....",
  "....OWWWWWWWWWWWWWWWWWWWWO....",
  "....OWWPWWWWNNWWWWWPWWWWWO....",
  "..OOOOOWWSWWWWWWSWWWWWWWWOOO..",
  ".OCCOCCOOWSWWWWSWWWWWWWWO.OSO.",
  ".ORRRRRSSOWWWWWWWWWWWWWWO.OOO.",
  ".ORWRRRSOSSSSSSSSSSSSSOO......",
  "..ORRROOOSSSSSSSSSSSSO........",
  "...ORO...OOOOSSSSOOOO.........",
  "....O........OOOO.............",
  "..............................",
];

// Open eyes (drawn over BODY) and the one-row closed eyes shown mid-blink.
const EYES_OPEN = [
  [9, 8, "H"], [10, 8, "K"], [15, 8, "H"], [16, 8, "K"],
  [9, 9, "K"], [10, 9, "K"], [15, 9, "K"], [16, 9, "K"],
  [9, 10, "K"], [10, 10, "K"], [15, 10, "K"], [16, 10, "K"],
] as const;
const EYES_SHUT = [
  [9, 10, "K"], [10, 10, "K"], [15, 10, "K"], [16, 10, "K"],
] as const;
// Steam curling up from the mug: two frames that take turns.
const STEAM_A = [[2, 11], [3, 9], [2, 7]] as const;
const STEAM_B = [[3, 10], [2, 8], [3, 6]] as const;

const PALETTE: Record<string, string> = {
  O: "#2b3040", // outline
  W: "#f5f7fc", // fur
  S: "#c6d1e4", // fur shade
  K: "#111318", // eye
  H: "#ffffff", // eye shine
  N: "#3b2b2b", // nose
  P: "#ffadc6", // cheeks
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
  const height = (width * 20) / 30;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 30 20"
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
            <rect key={`a${x}-${y}`} x={x} y={y} width={1} height={1} fill="#d9dde8" />
          ))}
        </g>
        <g className="seal-steam-b">
          {STEAM_B.map(([x, y]) => (
            <rect key={`b${x}-${y}`} x={x} y={y} width={1} height={1} fill="#d9dde8" />
          ))}
        </g>
      </g>
    </svg>
  );
}
