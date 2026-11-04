/**
 * The Donate mascot: a pixel harp seal pup, lying on its belly with its tail
 * flippers up, hugging a heart-shaped coffee mug.
 * Plain SVG rects (crisp edges), animated by CSS in globals.css (`.seal-*`):
 * a two-step bob, a blink every few seconds and rising steam. Motion stops
 * under prefers-reduced-motion. No image request, no script.
 */

// 24 x 17 grid. One character per pixel; "." is empty.
const BODY = [
  "........................",
  "........................",
  "......OOOOO.............",
  ".....OWWWWWO............",
  "....OWWWWWWWO...........",
  "...OWWWWWWWWWOOOO....OO.",
  "...OWWWWWWWWWWWWWO..OSO.",
  "...OWWWWWWWWWWWWWWOOSO..",
  "...OPWWNNWWPWWWWWWWSSO..",
  "...OWWSWWSWWWWWWWWWSO...",
  ".OOOOOWWWWWWWWWWWWSO....",
  "OWCOCCOOWWWWWWWWWSSO....",
  "ORRRRRSSOWWWWWSSSO......",
  "ORRRRRSSOSSSSSOOO.......",
  ".ORRROOOOOOOOO..........",
  "..ORO...................",
  "...O....................",
];

// Open eyes (drawn over BODY) and the one-row closed eyes shown mid-blink.
const EYES_OPEN = [
  [5, 6, "H"], [6, 6, "K"], [9, 6, "H"], [10, 6, "K"],
  [5, 7, "K"], [6, 7, "K"], [9, 7, "K"], [10, 7, "K"],
] as const;
const EYES_SHUT = [
  [5, 7, "K"], [6, 7, "K"], [9, 7, "K"], [10, 7, "K"],
] as const;
// Steam curling up from the mug: two frames that take turns.
const STEAM_A = [[1, 9], [2, 7], [1, 5]] as const;
const STEAM_B = [[2, 8], [1, 6], [2, 4]] as const;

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
  const height = (width * 17) / 24;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 17"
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
