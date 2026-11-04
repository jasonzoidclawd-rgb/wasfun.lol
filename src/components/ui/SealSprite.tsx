/**
 * The Donate mascot: a cream-white pixel harp seal pup sitting up, pear
 * shaped, with big black eyes, a dark muzzle and whisker dots, hugging a
 * heart-shaped coffee mug. Plain SVG rects (crisp edges), animated by CSS in
 * globals.css (`.seal-*`): a one-pixel bob, a blink every few seconds and two
 * pink sparkles. Motion stops under prefers-reduced-motion. No image request,
 * no script.
 */

// 24 x 24 grid. One character per pixel; "." is empty.
const BODY = [
  "........................",
  "........................",
  ".........OOOOOO.........",
  ".......OOWWWWWWOO.......",
  "......OWWWWWWWWWWO......",
  "......OWWWWWWWWWWO......",
  ".....OWWMWWWWWWMWWO.....",
  ".....OWWWWWWWWWWWWO.....",
  ".....OWWWWWWWWWWWWO.....",
  ".....OWWWWWWWWWWWWO.....",
  ".....OWWWWWWWWWWWWO.....",
  ".....OWWWWWKKWWWWWO.....",
  "....OWWWSWMKKMWSWWWO....",
  "...OWWWSWWMMMMWWSWWWO...",
  "...OWWWWSWWMMWWSWWWWO...",
  "...OWWWWWWWWWWWWWWWWO...",
  "..OSWWWWSWOOWOOSWWWWSO..",
  "..OSWWWSSOCCOCCSSWWWSO..",
  "...OWWWSSORRRRRSSWWWO...",
  "...OWWWWWORWRRROWWWWO...",
  "....OWWWWWORRROWWWWO....",
  ".....OOSSSSOROSSSOO.....",
  ".......OOOOOOOOOO.......",
  "........................",
];

// Open eyes (drawn over BODY) and the one-row closed eyes shown mid-blink.
const EYES_OPEN = [
  [7, 8, "H"], [8, 8, "K"], [9, 8, "K"], [7, 9, "K"], [8, 9, "K"], [9, 9, "K"], [7, 10, "K"], [8, 10, "K"], [9, 10, "K"], [14, 8, "H"], [15, 8, "K"], [16, 8, "K"], [14, 9, "K"], [15, 9, "K"], [16, 9, "K"], [14, 10, "K"], [15, 10, "K"], [16, 10, "K"],
] as const;
const EYES_SHUT = [
  [7, 9, "K"], [8, 9, "K"], [9, 9, "K"], [14, 9, "K"], [15, 9, "K"], [16, 9, "K"],
] as const;
// Little pink sparkles beside the head: two frames that take turns.
const STEAM_A = [[19, 7], [21, 5], [3, 6]] as const;
const STEAM_B = [[20, 6], [19, 4], [4, 4]] as const;

const PALETTE: Record<string, string> = {
  O: "#4a4338", // outline
  W: "#fbf6e8", // cream fur
  S: "#e6dcc4", // fur shade
  M: "#8f8678", // muzzle and brow spots
  K: "#14110e", // eyes and nose
  H: "#ffffff", // eye shine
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
  const height = width;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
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
