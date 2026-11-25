/**
 * The Donate mascot: an original pixel mummy, starved dry, begging. It holds
 * out an empty mug (the joke beside it says the owner is starving and asks for
 * a coffee), its hand shakes, a loose wrap flutters and a fly circles the
 * empty mug. When the element with `mascot-host` around it is hovered,
 * focused or carries `data-happy`, its eyes light up with hope, the fly leaves
 * and a coin keeps dropping into the mug.
 *
 * Drawn on a 52 x 36 grid and always shown 52 px wide, so one grid pixel is
 * one CSS pixel: even on 1x screens, crisp on 2x and 3x. Plain SVG rects,
 * pixel-step CSS motion in globals.css (`.mm-*`), nothing under
 * prefers-reduced-motion. No image request, no script.
 *
 * Three poses are drawn while the owner picks one: a: sitting, holding out the
 * mug; b: the same pose unwrapped, a bare dried corpse with a tin cup; c:
 * collapsed face down, still holding out the mug while its soul floats off.
 */

/** A layer: rows of pixels ("." is empty) with their top-left corner at (x, y). */
type Layer = { x: number; y: number; rows: readonly string[] };

type Pose = Record<
  "still" | "eyes" | "hope" | "coin" | "reach" | "flapA" | "flapB" | "flyA" | "flyB",
  Layer
>;

export type MummyVariant = "a" | "b" | "c";

const POSES: Record<MummyVariant, Pose> = {
  a: {
    still: { x: 2, y: 0, rows: [
        "...........OOO................",
        "........OOOBBBOOO.............",
        ".......OBBBBbbBBBO............",
        "......OBBBbbBBBBbbO...........",
        "......OBbbBBBBbbBBO...........",
        ".....ObbBbKKbbKKbBbO..........",
        ".....OBBKKKKBBKKKKBO..........",
        ".....OBKKKKKBBKKKKKO..........",
        ".....ObKKKKKbbKKKKKO..........",
        ".....OBBKKbbBBBBKKBO..........",
        "......OBbbBBBBbbBBO...........",
        "......ObBBBBKKBBBBO...........",
        ".......OBBbKKKKBbO............",
        ".......OOOOKKKKOO.............",
        ".......OBBbOKKBBO.............",
        ".......OBBBBBbbbO.............",
        "......OObbBBBBBOBOOO..........",
        "......OOBBbbbBBBOOBbOO........",
        "......OOBBBBBbbbBOOOObOOO.....",
        ".....ObObbBBBBBBbO...OObBOO...",
        ".....OBOBBbbbBBBBO.....OOOBOOO",
        ".....OBOBBBBBbbbBO........OOBO",
        ".....OObbbBBBBBBbbO.........OO",
        ".....OOBBBbbbBBBBBO...........",
        ".....OOBBBBBBbbbBBO...........",
        ".....OObbbBBBBBBbbO...........",
        "....OBOBBBbbbBBBBBO...........",
        "....OBBOBBBBBbbbBBBO..........",
        "....OOObbbBBBBBBbbbO..........",
        "..OOOOOOOOOOOOOOOOOOOO........",
        ".OBBbBBbBBBbBBbBBbBBBbO.......",
        "OBBbBBbBBBbBBbBBbBBBbBBO......",
        "OBbBBbBBbbBBbBBbBBbbBBbO......",
        ".OOBbBBbBBBbBBbBBbBBBOO.......",
        "...OOOOBBBbBBbBBbOOOO.........",
        ".......OOOOOOOOOO.............",
      ] },
    eyes: { x: 12, y: 7, rows: [
        "H....H",
      ] },
    hope: { x: 11, y: 6, rows: [
        "HH....HH",
        "HH....HH",
      ] },
    coin: { x: 35, y: 18, rows: [
        ".YY.",
        "YyYY",
        "YYyY",
        ".YY.",
      ] },
    reach: { x: 30, y: 18, rows: [
        "..UUUUUUUUUUU...",
        "..UKKKKKKKKKU...",
        ".OOKKKKKKKKKUUU.",
        "OBBOKKKKKKKKUUDU",
        "OBLBOXXXXXXXUU.U",
        "OBBOCCCCCCCDUUDU",
        ".OOCRRCRRCCDUUU.",
        "..UCRRRRRCCDU...",
        "..UCCRR.CCCDU...",
        "..UCCCRCCCDDU...",
        "..UUUUUUUUUUU...",
      ] },
    flapA: { x: 21, y: 2, rows: [
        "OOO....",
        "BBBOO..",
        "OOOBBO.",
        "...OOBO",
        ".....O.",
      ] },
    flapB: { x: 21, y: 2, rows: [
        ".....O.",
        "...OOBO",
        "OOOBBO.",
        "BBBOO..",
        "OOO....",
      ] },
    flyA: { x: 44, y: 10, rows: [
        "f.f",
        "FFF",
      ] },
    flyB: { x: 44, y: 10, rows: [
        ".f.",
        "FFF",
      ] },
  },
  b: {
    still: { x: 3, y: 0, rows: [
        "...........4.................",
        "........4441444..............",
        "......44333311144............",
        "......43333311114............",
        ".....4333333111114...........",
        ".....4332KK31KK214...........",
        "....411KKKK11KKKK14..........",
        "....41KKKKK11KKKKK4..........",
        "....41KKKKK11KKKKK4..........",
        ".....41KK111111KK4...........",
        ".....4211111111112...........",
        "......4111KKKK114............",
        "......441K5K5KK44............",
        "......444KKKKKK4.............",
        "......4111K5K514.............",
        ".....44111131114.............",
        ".....4411113114144...........",
        ".....4422223222444444........",
        "....414111131114..44144......",
        "....4412222322224...444444...",
        "....4411111311114......44144.",
        "....4412222322224........4444",
        "....4411111311114............",
        "...41412222322224............",
        "...44411111311114............",
        "...441111113111114...........",
        "...441111111111114...........",
        "...4444444444444444..........",
        "...4666666666666664..........",
        "..466666666666666664.........",
        "..444444444444444444.........",
        "..441111144444441114.........",
        "4441444444441111444444.......",
        "44444444444.4444444114.......",
        "...................444.......",
      ] },
    eyes: { x: 12, y: 7, rows: [
        "H....H",
      ] },
    hope: { x: 11, y: 6, rows: [
        "HH....HH",
        "HH....HH",
      ] },
    coin: { x: 35, y: 18, rows: [
        ".YY.",
        "YyYY",
        "YYyY",
        ".YY.",
      ] },
    reach: { x: 30, y: 18, rows: [
        "..nnnnnnnnnnn",
        "..nKKKKKKKKKn",
        ".44KKKKKKKKKn",
        "4114mmmmmmmmn",
        "41314mmmmmmnn",
        "4114mmmmnmmnn",
        ".44nnnnnnnnnn",
        "..nmmmmmmmmnn",
        "..nmmmnmmmmnn",
        "..nmmmmmmmnnn",
        "..nnnnnnnnnnn",
      ] },
    flapA: { x: 10, y: 0, rows: [
        "4...4..4",
        "4..4..4.",
        ".4...4..",
      ] },
    flapB: { x: 10, y: 0, rows: [
        "..4..4.4",
        ".4..4..4",
        "4...4...",
      ] },
    flyA: { x: 44, y: 10, rows: [
        "f.f",
        "FFF",
      ] },
    flyB: { x: 44, y: 10, rows: [
        ".f.",
        "FFF",
      ] },
  },
  c: {
    still: { x: 0, y: 21, rows: [
        "........................OOOOOOO.......",
        ".......................OBBBBbbBO......",
        "......................OBBBbbBBBBO.....",
        ".....................OBBbbBBBBbbBO....",
        ".....................ObbBbKKbKKbBO....",
        "..........OOOOOOOOOO.OBBKKKKBKKKKO....",
        ".......OOOBBBBBbbbBBOOBKKKKKBKKKKK....",
        "......ObBBBBBbbBBBBBbObbKKKBbbKKKO....",
        ".....OBBBBbbbBBBBBbbBOBBBBbbBBOOOOOOOO",
        "..OOOOBBbbBBBBBbbbBBBBOBbbBKKBOOOOOOOO",
        ".ObbBObbBBBBBbbBBBBBbbbOBBKKKKBO......",
        "ObBBBbOBBBbbbBBBBBbOOOOOOOOOOOO.......",
        ".OBBbOOOOOBBBBBbbbBOOOBbBOOO..........",
        "..OOO.....OOOOOOOOOO..OOOOOO..........",
      ] },
    eyes: { x: 26, y: 26, rows: [
        "H...H",
      ] },
    hope: { x: 25, y: 26, rows: [
        "HH...HH",
        "HH...HH",
      ] },
    coin: { x: 41, y: 24, rows: [
        ".YY.",
        "YyYY",
        "YYyY",
        ".YY.",
      ] },
    reach: { x: 36, y: 24, rows: [
        "..UUUUUUUUUUU...",
        "..UKKKKKKKKKU...",
        "..UKKKKKKKKKUUU.",
        ".OOXXXXXXXXXUUDU",
        "OBBOCCCCCCCDUU.U",
        "OBLBORCRRCCDUUDU",
        "OBBORRRRRCCDUUU.",
        ".OOCCRR.CCCDU...",
        "..UCCCRCCCDDU...",
        "..UCCCCCCCDDU...",
        "..UUUUUUUUUUU...",
      ] },
    flapA: { x: 8, y: 16, rows: [
        "...gggg...",
        "..gggggg..",
        ".gKggggKg.",
        ".gggggggg.",
        ".gggKKggg.",
        ".ggggggggg",
        "gggggggghg",
        ".ggghgghg.",
        "..gh.gh.h.",
        "...h..h...",
      ] },
    flapB: { x: 8, y: 15, rows: [
        "...gggg...",
        "..gggggg..",
        ".gKggggKg.",
        ".gggggggg.",
        ".gggKKggg.",
        ".ggggggggg",
        "gggggggghg",
        ".ggghgghg.",
        "..gh.gh.h.",
        "...h..h...",
      ] },
    flyA: { x: 44, y: 14, rows: [
        "f.f",
        "FFF",
      ] },
    flyB: { x: 44, y: 14, rows: [
        ".f.",
        "FFF",
      ] },
  },
};

const PALETTE: Record<string, string> = {
  "1": "#b08a5e", // dried skin
  "2": "#86684a", // skin shade, ribs
  "3": "#cfab7c", // skin highlight
  "4": "#5a4130", // dried skin outline
  "5": "#efe2c4", // teeth
  "6": "#9a9384", // rag
  B: "#e3d7b4", // bandage
  C: "#bfe2ff", // mug
  D: "#8fc4ee", // mug shade
  F: "#77737e", // fly body
  H: "#fff1b8", // eye glint
  K: "#14100c", // hollow (eyes, mouth, empty mug)
  L: "#f4ecd2", // bandage highlight
  O: "#6f5c44", // bandage outline
  R: "#ff5d8f", // heart on the mug
  U: "#5a9fd4", // mug outline
  X: "#3a5f80", // dry ring where the coffee used to be
  Y: "#ffd75e", // coin
  b: "#b7a582", // bandage seam
  f: "#dfeaf2", // fly wings
  g: "#eef6ff", // soul
  h: "#b9cbe0", // soul shade
  m: "#c4c9cf", // tin cup
  n: "#8d939a", // tin cup shade
  y: "#c9962b", // coin shine
};

export const MUMMY_GRID = { width: 52, height: 36 };

type Run = { x: number; y: number; w: number; fill: string };

/** Merge each row's same-colour pixels into one rect, so the SVG stays small. */
function runs({ x: dx, y: dy, rows }: Layer): Run[] {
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

function Part({ name, layer }: { name: string; layer: Layer }) {
  return (
    <g className={name}>
      {runs(layer).map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </g>
  );
}

/** One grid pixel per CSS pixel: 52 x 36. */
export function MummySprite({ variant = "a", className = "" }: { variant?: MummyVariant; className?: string }) {
  const p = POSES[variant];
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${MUMMY_GRID.width} ${MUMMY_GRID.height}`}
      width={MUMMY_GRID.width}
      height={MUMMY_GRID.height}
      shapeRendering="crispEdges"
      data-pose={variant}
      className={`mummy-sprite block shrink-0 overflow-visible ${className}`}
    >
      <Part name="mm-still" layer={p.still} />
      <Part name="mm-eyes" layer={p.eyes} />
      <Part name="mm-hope" layer={p.hope} />
      <Part name="mm-coin" layer={p.coin} />
      <Part name="mm-reach" layer={p.reach} />
      <Part name="mm-flap-a" layer={p.flapA} />
      <Part name="mm-flap-b" layer={p.flapB} />
      <g className="mm-fly">
        <Part name="mm-fly-a" layer={p.flyA} />
        <Part name="mm-fly-b" layer={p.flyB} />
      </g>
    </svg>
  );
}
