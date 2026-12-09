import type { TooltipEntry, TooltipPart, TooltipValue } from "@/lib/game-tooltips/data";

/**
 * Augment number changes in the player's words.
 *
 * The data lane diffs an augment's kiwi.bin spell: `values.<DataValue>` and
 * `formulas.<Calculation>.<part>.<field>` (CommunityDragon prints a name it
 * cannot unhash as `{8 hex}`). Those paths are Riot's internal keys, not text
 * a player reads. The in-game tooltip (public/data/game-tooltips/<locale>.json)
 * names the same slots (`@Calc_Damage@` → `{ n: "Calc_Damage" }`) inside
 * Riot's own sentence in 13 languages, so a change that lands on a tooltip
 * slot is shown as that sentence with the slot written old → new.
 *
 * Every join is checked, never assumed:
 * - a hashed name counts only when Riot's bin hash (FNV-1a 32 of the lower-
 *   cased name) of a slot in this augment's tooltip equals it;
 * - the tooltip shows one side of the change (the live patch: `after`; a PBE
 *   preview: `before`); every changed number must equal that side's value in
 *   the slot, a ratio must match exactly one of the slot's ratios, or the slot
 *   is not shown as a sentence.
 * Anything else is "unnamed": the page folds it with Riot's own key, it never
 * gets an invented label.
 */

export interface SlotMetricInput {
  label: string;
  before: unknown;
  after: unknown;
}

export interface UnnamedSlotChange {
  /** Riot's key without the `values.` / `formulas.` prefix. */
  key: string;
  before: unknown;
  after: unknown;
}

export interface AugmentSlotDiff {
  /** Tooltip clauses that hold a changed slot; that slot carries `was` (the old value). */
  clauses: TooltipPart[][];
  /** Changes shown inside a clause (duplicates counted once). */
  named: number;
  /** Changes with no checked tooltip slot. */
  unnamed: UnnamedSlotChange[];
  /** Metrics that are not spell numbers (tooltip text, pool flags...), untouched. */
  rest: SlotMetricInput[];
}

/** Which side of the change the tooltip file shows. */
export type TooltipSide = "after" | "before";

/** Riot's bin hash: FNV-1a 32-bit of the lower-cased name, as CommunityDragon prints it. */
export function binHash(name: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(name.toLowerCase())) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

interface SlotChange {
  /** Key as published, for the unnamed fold. */
  key: string;
  /** Calculation or DataValue name, unhashed when possible. */
  slot: string;
  part: number;
  field: string;
  before: unknown;
  after: unknown;
}

const FORMULA_RE = /^formulas\.(.+)\.(\d+)\.([A-Za-z]+)$/;
const HASH_RE = /^\{([0-9a-f]{8})\}$/;

/** `Augment_BrassBlast_ChargeUp.{24319826}` → `{24319826}`: a sub-spell's copy of the same calculation. */
const lastSegment = (path: string) => path.split(".").pop() ?? path;

function parse(metric: SlotMetricInput): SlotChange | null {
  const formula = FORMULA_RE.exec(metric.label);
  if (formula) {
    return {
      key: metric.label.slice("formulas.".length),
      slot: lastSegment(formula[1]),
      part: Number(formula[2]),
      field: formula[3],
      before: metric.before,
      after: metric.after,
    };
  }
  if (metric.label.startsWith("values.") && metric.label.length > "values.".length) {
    const key = metric.label.slice("values.".length);
    return { key, slot: lastSegment(key), part: 0, field: "Value", before: metric.before, after: metric.after };
  }
  return null;
}

function slotNames(entry: TooltipEntry | null): string[] {
  const names = new Set<string>();
  const walk = (parts: TooltipPart[] | undefined) => {
    for (const part of parts ?? []) if (typeof part !== "string" && part.n) names.add(part.n);
  };
  walk(entry?.text);
  walk(entry?.below);
  return [...names];
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && /^-?\d+(?:\.\d+)?(?:e-?\d+)?$/i.test(value.trim())) return Number(value);
  return null;
}

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/** Where a changed number sits in a tooltip value. */
type Locator =
  | { at: "lv"; index: 0 | 1; scale: number }
  | { at: "b"; scale: number }
  | { at: "r"; index: number; scale: number };

/**
 * game_tooltips.py multiplies a percent slot by 100 (mDisplayAsPercent, or a
 * `@X*100@` template): a value reads either unscaled or ×100.
 */
const scales = (value: TooltipValue) => (value.pct ? [100, 1] : [1, 100]);

function locate(value: TooltipValue, field: string, target: number): Locator | null {
  if (value.x || value.gap || value.live || value.st || value.lva) return null;
  for (const scale of scales(value)) {
    if (field === "StartValue" || field === "EndValue") {
      const index = field === "StartValue" ? 0 : 1;
      if (value.lv?.length === 2 && same(value.lv[index], target * scale)) return { at: "lv", index, scale };
    } else if (field === "Number" || field === "Value") {
      if (!value.lv && value.b?.length === 1 && same(value.b[0], target * scale)) return { at: "b", scale };
    } else if (field === "Coefficient") {
      const hits = (value.r ?? [])
        .map((ratio, index) => ({ ratio, index }))
        .filter(({ ratio }) => !ratio.lv && ratio.c?.length === 1 && same(ratio.c[0], target * scale));
      // Two ratios with the same number: which one moved is unknown.
      if (hits.length === 1) return { at: "r", index: hits[0].index, scale };
      if (hits.length > 1) return null;
    }
  }
  return null;
}

function read(value: TooltipValue, where: Locator): number | null {
  if (where.at === "lv") return value.lv?.[where.index] ?? null;
  if (where.at === "b") return value.b?.[0] ?? null;
  return value.r?.[where.index]?.c?.[0] ?? null;
}

function write(value: TooltipValue, where: Locator, next: number): TooltipValue {
  if (where.at === "lv") {
    const lv = [...(value.lv ?? [])];
    lv[where.index] = next;
    return { ...value, lv };
  }
  if (where.at === "b") return { ...value, b: [next] };
  const r = (value.r ?? []).map((ratio, index) => (index === where.index ? { ...ratio, c: [next] } : ratio));
  return { ...value, r };
}

/**
 * The slot as it reads on the other side of the change, or null when any
 * changed number does not sit where the tooltip says it should.
 */
function otherSide(value: TooltipValue, changes: SlotChange[], side: TooltipSide): TooltipValue | null {
  // Melee and ranged: Riot writes the melee formula, the ranged one is a fixed multiple of it.
  const head = value.split ? value.split[0] : value;
  let headOther: TooltipValue = head;
  const moves: { where: Locator; shown: number; other: number }[] = [];
  for (const change of changes) {
    const shown = toNumber(side === "after" ? change.after : change.before);
    const other = toNumber(side === "after" ? change.before : change.after);
    if (shown === null || other === null) return null;
    const where = locate(head, change.field, shown);
    if (!where) return null;
    moves.push({ where, shown: read(head, where) ?? 0, other: other * where.scale });
  }
  for (const move of moves) headOther = write(headOther, move.where, move.other);
  if (!value.split) return headOther;
  const rest: TooltipValue[] = [];
  for (const branch of value.split.slice(1)) {
    let next = branch;
    for (const move of moves) {
      const current = read(branch, move.where);
      if (current === null || move.shown === 0) return null;
      if (move.where.at === "r" && branch.r?.[move.where.index]?.s !== head.r?.[move.where.index]?.s) return null;
      next = write(next, move.where, (current * move.other) / move.shown);
    }
    rest.push(next);
  }
  return { ...value, split: [headOther, ...rest] };
}

const BREAK_RE = /<br\s*\/?>/i;
// A sentence ends at . ! ? (or the CJK full stops) before a space, a tag or the end of the string.
const SENTENCE_RE = /([.!?](?=\s|<|$)|[。！？])/;

/** Riot's tooltip cut into sentences and lines, each a list of parts. */
export function tooltipClauses(parts: TooltipPart[]): TooltipPart[][] {
  const clauses: TooltipPart[][] = [[]];
  const close = () => {
    if (clauses[clauses.length - 1].length) clauses.push([]);
  };
  for (const part of parts) {
    if (typeof part !== "string") {
      clauses[clauses.length - 1].push(part);
      continue;
    }
    const lines = part.split(BREAK_RE);
    lines.forEach((line, lineIndex) => {
      if (lineIndex > 0) close();
      const pieces = line.split(SENTENCE_RE);
      // split() with a capture group alternates text and the stop that ended it
      for (let i = 0; i < pieces.length; i += 2) {
        const text = pieces[i] + (pieces[i + 1] ?? "");
        if (text) clauses[clauses.length - 1].push(text);
        if (pieces[i + 1]) close();
      }
    });
  }
  return clauses.filter((clause) => clause.some((part) => typeof part !== "string" || part.replace(/<[^>]*>/g, "").trim()));
}

/**
 * Turn an augment's spell-number metrics into tooltip clauses (reader's
 * language) plus the changes that could not be named.
 *
 * `english` names the slots (hash lookups use it); `reader` is the tooltip in
 * the page's language (English when there is no other).
 */
export function diffAugmentSlots(
  metrics: SlotMetricInput[],
  english: TooltipEntry | null,
  reader: TooltipEntry | null,
  side: TooltipSide,
): AugmentSlotDiff {
  const rest: SlotMetricInput[] = [];
  const changes: SlotChange[] = [];
  const seen = new Map<string, SlotChange>();
  const names = slotNames(english ?? reader);
  const byHash = new Map(names.map((name) => [binHash(name), name]));

  for (const metric of metrics) {
    const change = parse(metric);
    if (!change) {
      rest.push(metric);
      continue;
    }
    const hash = HASH_RE.exec(change.slot)?.[1];
    if (hash && byHash.has(hash)) {
      change.slot = byHash.get(hash)!;
      change.key = change.key.split(`{${hash}}`).join(change.slot);
    }
    // A sub-spell often repeats its parent's calculation: one change, printed once.
    const id = `${change.slot}|${change.part}|${change.field}|${String(change.before)}|${String(change.after)}`;
    if (seen.has(id)) continue;
    seen.set(id, change);
    changes.push(change);
  }

  const groups = new Map<string, SlotChange[]>();
  for (const change of changes) groups.set(change.slot, [...(groups.get(change.slot) ?? []), change]);

  const readerParts = reader ? [...reader.text, ...(reader.below ?? [])] : [];
  const replaced = new Map<string, TooltipValue>();
  const unnamed: UnnamedSlotChange[] = [];
  let named = 0;

  for (const [slot, group] of groups) {
    const shown = readerParts.find((part): part is TooltipValue => typeof part !== "string" && part.n === slot);
    const other = shown ? otherSide(shown, group, side) : null;
    if (!shown || !other) {
      for (const change of group) unnamed.push({ key: change.key, before: change.before, after: change.after });
      continue;
    }
    const before = side === "after" ? other : shown;
    const after = side === "after" ? shown : other;
    replaced.set(slot, { ...after, was: before });
    named += group.length;
  }

  const all = reader ? [reader.text, reader.below ?? []].flatMap(tooltipClauses) : [];
  const holds = (clause: TooltipPart[]) => clause.some((part) => typeof part !== "string" && part.n && replaced.has(part.n));
  const clauses: TooltipPart[][] = [];
  all.forEach((clause, index) => {
    if (!holds(clause)) return;
    // "(10 Mana to 1 Ability Power)" explains the sentence before it: keep that sentence too.
    const previous = all[index - 1];
    if (startsWithParen(clause) && previous && !holds(previous) && !clauses.includes(previous)) clauses.push(previous);
    clauses.push(clause);
  });

  return {
    clauses: clauses.map((clause) =>
      clause.map((part) => (typeof part !== "string" && part.n && replaced.has(part.n) ? replaced.get(part.n)! : part)),
    ),
    named,
    unnamed,
    rest,
  };
}

function startsWithParen(clause: TooltipPart[]): boolean {
  const first = clause[0];
  return typeof first === "string" && /^\s*(<[^>]*>\s*)*[(（]/.test(first);
}
