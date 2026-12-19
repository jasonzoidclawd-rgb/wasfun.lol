import { ASSET_PREFIX } from "@/lib/assets/asset-src";
import type { TooltipPart, TooltipValue } from "./data";

/**
 * Riot tooltip markup → a small tree. Only `<br>`, `%i:icon%` and named tags
 * are understood; a tag never becomes HTML, it only picks a style, so the text
 * from the data file can never inject markup.
 */
export type TooltipNode =
  | { kind: "text"; text: string }
  /** `percentSign`: Riot's template prints its own "%" right beside the slot (`@Damage@%`, Turkish `%@Damage@`). */
  | { kind: "value"; value: TooltipValue; percentSign?: boolean }
  | { kind: "br" }
  | { kind: "icon"; name: string }
  | { kind: "tag"; tag: string; color?: string; children: TooltipNode[] };

const TOKEN = /<br\s*\/?>|<\/?([A-Za-z][A-Za-z0-9_]*)([^<>]*)>|%i:([A-Za-z0-9_]+)%|\u0001(\d+)\u0001/g;
const COLOR = /color\s*=\s*['"]?(#[0-9a-fA-F]{6})['"]?/;
// The "%" Riot's text prints beside a slot: "9%", "9&nbsp;%" (German), "%9" (Turkish). The "%" that
// closes an icon (`%i:cooldown%`) is none. Same reading as scripts/game_tooltips.py SIGN_AFTER.
const SIGN_AFTER = /^(?:&nbsp;|[ \u00a0])?%(?!i:)/;
const SIGN_BEFORE = /%$/;
const ICON_BEFORE = /%i:[A-Za-z0-9_]+%$/;

/** Does the template print a "%" right beside the value at `index`? */
export function percentSignBeside(parts: TooltipPart[], index: number): boolean {
  const next = parts[index + 1];
  const previous = parts[index - 1];
  return (
    (typeof next === "string" && SIGN_AFTER.test(next)) ||
    (typeof previous === "string" && SIGN_BEFORE.test(previous) && !ICON_BEFORE.test(previous))
  );
}

export function parseTooltip(parts: TooltipPart[]): TooltipNode[] {
  const values: { value: TooltipValue; percentSign: boolean }[] = [];
  const source = parts
    .map((part, i) =>
      typeof part === "string"
        ? part.replace(/\u0001/g, "")
        : `\u0001${values.push({ value: part, percentSign: part.ps ?? percentSignBeside(parts, i) }) - 1}\u0001`,
    )
    .join("");
  const root: TooltipNode[] = [];
  const stack: { tag: string; children: TooltipNode[] }[] = [{ tag: "", children: root }];
  const top = () => stack[stack.length - 1].children;
  let cursor = 0;
  for (const match of source.matchAll(TOKEN)) {
    const at = match.index ?? 0;
    if (at > cursor) top().push({ kind: "text", text: decode(source.slice(cursor, at)) });
    cursor = at + match[0].length;
    const [token, tag, attrs, icon, value] = match;
    if (value !== undefined) {
      const found = values[Number(value)];
      top().push(found.percentSign ? { kind: "value", ...found } : { kind: "value", value: found.value });
    }
    else if (icon) top().push({ kind: "icon", name: icon });
    else if (/^<br/i.test(token)) top().push({ kind: "br" });
    else if (token.startsWith("</")) {
      // close the nearest open tag of that name; a stray close tag is ignored
      const index = stack.map((s) => s.tag.toLowerCase()).lastIndexOf(tag.toLowerCase());
      if (index > 0) stack.length = index;
    } else {
      const node: TooltipNode = { kind: "tag", tag, children: [] };
      const color = COLOR.exec(attrs ?? "")?.[1];
      if (color) node.color = color;
      top().push(node);
      stack.push({ tag, children: node.children });
    }
  }
  if (cursor < source.length) top().push({ kind: "text", text: decode(source.slice(cursor)) });
  return root;
}

function decode(text: string): string {
  return text.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

/** Text without markup, for meta descriptions and search snippets. */
export function plainTooltip(
  nodes: TooltipNode[],
  formatValue: (value: TooltipValue, percentSign: boolean) => string,
): string {
  const out: string[] = [];
  const walk = (list: TooltipNode[]) => {
    for (const node of list) {
      if (node.kind === "text") out.push(node.text);
      else if (node.kind === "value") out.push(formatValue(node.value, Boolean(node.percentSign)));
      else if (node.kind === "br") out.push(" ");
      else if (node.kind === "tag") walk(node.children);
    }
  };
  walk(nodes);
  return out.join("").replace(/\s{2,}/g, " ").trim();
}

/** Riot's stat icons (CommunityDragon texticons/lol/statsicon), by the stat a ratio reads. */
const STAT_ICONS: Record<string, string> = {
  ap: "scaleap", ad: "scalead", health: "scalehealth", armor: "scalearmor", magic_resist: "scalemr",
  move_speed: "scalems", ability_haste: "scaleah", attack_speed: "scaleas", crit_chance: "scalecrit",
  crit_damage: "scalecritmult", lethality: "scaleapen", flat_magic_penetration: "scalempen", life_steal: "scalels",
  heal_shield_power: "scalehealshield", mana: "scalemana", attack_range: "scalerange",
  current_health: "scalehealth", missing_health: "scalehealth", current_health_percent: "scalehealth",
  missing_health_percent: "scalehealth", fury: "scalemana",
};

/** Served by wasfun.lol (/assets/cd), never hotlinked: see src/lib/assets/asset-src.ts. */
const ICON_ROOT = `${ASSET_PREFIX}latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol`;

/** The stat behind a ratio key: "bonus_ad" → "ad", "target_bonus_health" → "health". */
export function baseStat(key: string): string {
  return key.replace(/^target_/, "").replace(/^(bonus|base)_/, "");
}

export function statIconUrl(key: string): string | null {
  const icon = STAT_ICONS[baseStat(key)];
  return icon ? `${ICON_ROOT}/statsicon/${icon}.png` : null;
}

/**
 * `%i:scaleAP%` and friends in Riot's text: the texticon file of that name,
 * where Riot ships one (CommunityDragon files.exported.txt, 26.22).
 */
const INLINE_ICONS: Record<string, "statsicon" | "gameplay"> = Object.fromEntries([
  ...["scaleap", "scalead", "scalehealth", "scalearmor", "scalemr", "scalems", "scaleah", "scaleas", "scalecrit",
    "scalecritmult", "scaleapen", "scalempen", "scalels", "scalehealshield", "scalemana", "scalerange", "scalelevel",
    "scalecooldown", "scalesv", "scaleadaptiveforce", "scalesize", "onhit", "scalemanaregen", "scalehpregen",
    "scaletenacity", "miniadaptiveforce"].map((k) => [k, "statsicon"] as const),
  ...["cooldown", "activeeffect", "goldcoins", "meleeactive", "meleeinactive", "rangedactive", "rangedinactive",
    "augment", "statanvil"].map((k) => [k, "gameplay"] as const),
]);

export function inlineIconUrl(name: string): string | null {
  const key = name.toLowerCase();
  const folder = INLINE_ICONS[key];
  return folder ? `${ICON_ROOT}/${folder}/${key}.png` : null;
}

/**
 * An item's stat lines as plain English text ("18 Lethality"), one per `<br>`,
 * from Riot's Mayhem tooltip. Null when a number is not a single flat value,
 * so the caller reports the gap instead of reading a wrong one.
 */
export function itemStatLines(stats: TooltipPart[]): string[] | null {
  const lines: TooltipNode[][] = [[]];
  for (const node of parseTooltip(stats)) {
    if (node.kind === "br") lines.push([]);
    else lines[lines.length - 1].push(node);
  }
  let exact = true;
  const flat = (value: TooltipValue) => {
    if (value.b?.length !== 1 || value.r || value.lv || value.st || value.split || value.gap) exact = false;
    return String(value.b?.[0] ?? "");
  };
  const out = lines.map((line) => plainTooltip(line, flat)).filter(Boolean);
  return exact ? out : null;
}
