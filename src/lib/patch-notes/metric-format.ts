import { formatUpTo } from "@/lib/i18n/format-decimal";
import { formatPbeValue } from "./pbe";

/**
 * Presentation helpers for CommunityDragon field diffs. The pipeline publishes
 * dotted field paths ("abilities.W.cooldown_coefficients") and Python-style
 * value strings ("[24.0, 22.0]"); these turn them into what a player reads in
 * Riot's own notes ("W · Cooldown: 24/22 → 24/20") without changing the data.
 */

/** Message keys under `patchNotes.fields`. */
export const METRIC_FIELD_KEYS = [
  "health",
  "healthPerLevel",
  "healthRegen",
  "healthRegenPerLevel",
  "mana",
  "manaPerLevel",
  "attackDamage",
  "attackDamagePerLevel",
  "attackSpeed",
  "attackSpeedRatio",
  "attackSpeedPerLevel",
  "attackRange",
  "armor",
  "armorPerLevel",
  "magicResistance",
  "magicResistancePerLevel",
  "moveSpeed",
  "cost",
  "cooldown",
  "range",
  "effect",
  "ratio",
  "tooltip",
  "description",
  "categories",
  "name",
  "rarity",
  "stats",
  "passive",
  "active",
  "pool",
] as const;

export type MetricFieldKey = (typeof METRIC_FIELD_KEYS)[number];

const FIELD_SET = new Set<string>(METRIC_FIELD_KEYS);

const ALIASES: Record<string, MetricFieldKey> = {
  movespeed: "moveSpeed",
  cost_coefficients: "cost",
  cooldown_coefficients: "cooldown",
  effect_amounts: "effect",
  coefficients: "ratio",
  mythic_passive: "passive",
  active_effects: "active",
};

export interface MetricLabel {
  /** Known field, or null when the path is not one we have a name for. */
  field: MetricFieldKey | null;
  /** Ability slot for `abilities.<slot>.*` paths. */
  ability: "Q" | "W" | "E" | "R" | null;
  /** The original path, shown when `field` is null. */
  raw: string;
}

function fieldKey(segment: string | undefined): MetricFieldKey | null {
  if (!segment) return null;
  if (segment in ALIASES) return ALIASES[segment];
  return FIELD_SET.has(segment) ? (segment as MetricFieldKey) : null;
}

export function describeMetricLabel(label: string): MetricLabel {
  const parts = label.split(".");
  if (parts[0] === "abilities" && /^[QWER]$/.test(parts[1] ?? "")) {
    return { field: fieldKey(parts[2]), ability: parts[1] as MetricLabel["ability"], raw: label };
  }
  if (parts[0] === "base_stats") {
    return { field: fieldKey(parts[1]), ability: null, raw: label };
  }
  if ((parts[0] === "values" || parts[0] === "formulas") && parts.length > 1) {
    // An augment's spell number (kiwi.bin DataValues / calculations): Riot's own name is the label.
    return { field: null, ability: null, raw: parts.slice(1).join(".") };
  }
  if (parts[0] === "stats") {
    return { field: "stats", ability: null, raw: label };
  }
  return { field: fieldKey(parts[0]), ability: null, raw: label };
}

export type MetricValue =
  | { type: "number"; value: number }
  | { type: "numbers"; values: number[] }
  | { type: "tags"; values: string[] }
  | { type: "text"; value: string }
  | { type: "empty" };

const NUMBER_RE = /^-?\d+(?:\.\d+)?(?:e-?\d+)?$/i;

function parseListBody(body: string): string[] {
  if (!body.trim()) return [];
  return body.split(",").map((part) => part.trim().replace(/^['"]|['"]$/g, ""));
}

export function parseMetricValue(raw: unknown): MetricValue {
  if (raw === null || raw === undefined) return { type: "empty" };
  if (typeof raw === "number") return { type: "number", value: raw };
  if (Array.isArray(raw)) {
    const parts = raw.map((value) => String(value));
    return parts.every((part) => NUMBER_RE.test(part))
      ? { type: "numbers", values: parts.map(Number) }
      : { type: "tags", values: parts };
  }
  if (typeof raw !== "string") return { type: "text", value: formatPbeValue(raw) };
  const value = raw.trim();
  if (!value) return { type: "empty" };
  if (NUMBER_RE.test(value)) return { type: "number", value: Number(value) };
  const list = /^\[([\s\S]*)\]$/.exec(value);
  if (list && !list[1].includes("[")) {
    const parts = parseListBody(list[1]);
    if (parts.length && parts.every((part) => NUMBER_RE.test(part))) {
      return { type: "numbers", values: parts.map(Number) };
    }
    if (parts.every((part) => /^[\w .'-]+$/.test(part))) return { type: "tags", values: parts };
  }
  const text = formatPbeValue(value);
  return text ? { type: "text", value: text } : { type: "empty" };
}

/** 3.0 → "3", 0.30000000000000004 → "0.3" ("0,3" in German); Riot prints values the same way. */
export function formatNumber(value: number, locale: string): string {
  if (!Number.isFinite(value)) return String(value);
  return formatUpTo(value, 4, locale);
}

export interface TextDiffPart {
  text: string;
  op: "same" | "removed" | "added";
}

const CJK_RE = /[぀-ヿ㐀-鿿가-힯]/;
const MAX_DIFF_TOKENS = 600;

function tokenize(text: string): string[] {
  // CJK runs have no spaces, so they diff per character; everything else per
  // word. A word carries its trailing space so spaces never anchor a match.
  return text.match(CJK_RE.test(text) ? /[぀-ヿ㐀-鿿가-힯]\s*|[^\s぀-ヿ㐀-鿿가-힯]+\s*|\s+/g : /\S+\s*|\s+/g) ?? [];
}

/** Below this share of unchanged text a redline is noise; show old and new whole. */
const MIN_SHARED_RATIO = 0.5;

function push(parts: TextDiffPart[], text: string, op: TextDiffPart["op"]) {
  const last = parts[parts.length - 1];
  if (last && last.op === op) last.text += text;
  else parts.push({ text, op });
}

/**
 * Word-level diff of two texts (longest common subsequence). Removed words come
 * before the words that replace them, as in a redline. Very long inputs fall
 * back to a whole-text replacement rather than an O(n·m) table.
 */
export function diffText(before: string, after: string): TextDiffPart[] {
  if (before === after) return before ? [{ text: before, op: "same" }] : [];
  const a = tokenize(before);
  const b = tokenize(after);
  if (a.length > MAX_DIFF_TOKENS || b.length > MAX_DIFF_TOKENS) {
    return [
      ...(before ? [{ text: before, op: "removed" as const }] : []),
      ...(after ? [{ text: after, op: "added" as const }] : []),
    ];
  }
  const rows = a.length + 1;
  const cols = b.length + 1;
  const lcs = new Uint16Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * cols + j] =
        a[i] === b[j]
          ? lcs[(i + 1) * cols + j + 1] + 1
          : Math.max(lcs[(i + 1) * cols + j], lcs[i * cols + j + 1]);
    }
  }
  const parts: TextDiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push(parts, a[i], "same");
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && lcs[(i + 1) * cols + j] >= lcs[i * cols + j + 1])) {
      push(parts, a[i], "removed");
      i++;
    } else {
      push(parts, b[j], "added");
      j++;
    }
  }
  const shared = parts.reduce((sum, part) => sum + (part.op === "same" ? part.text.length : 0), 0);
  if (shared < MIN_SHARED_RATIO * Math.max(before.length, after.length)) {
    return [
      ...(before ? [{ text: before, op: "removed" as const }] : []),
      ...(after ? [{ text: after, op: "added" as const }] : []),
    ];
  }
  return parts;
}

export interface RankDiff {
  before: string[];
  after: string[];
  /** Index i changed between before[i] and after[i]. */
  changed: boolean[];
}

/** Per-rank comparison for equal-length numeric arrays (cooldowns, costs). */
export function diffRanks(before: number[], after: number[], locale: string): RankDiff | null {
  if (before.length !== after.length || before.length === 0) return null;
  const b = before.map((value) => formatNumber(value, locale));
  const a = after.map((value) => formatNumber(value, locale));
  // "16/16/16/16/16" collapses to one value, as Riot writes flat values; each
  // side on its own, so "45/50/55/60/65 → 45" reads the way Riot's notes do.
  const flat = (values: string[]) => values.every((value) => value === values[0]);
  const shownBefore = flat(b) ? [b[0]] : b;
  if (flat(a)) return { before: shownBefore, after: [a[0]], changed: [b.some((value) => value !== a[0])] };
  return { before: shownBefore, after: a, changed: a.map((value, idx) => value !== b[idx]) };
}

export interface TagDiff {
  added: string[];
  removed: string[];
}

export function diffTags(before: string[], after: string[]): TagDiff {
  const was = new Set(before);
  const now = new Set(after);
  return {
    added: after.filter((tag) => !was.has(tag)),
    removed: before.filter((tag) => !now.has(tag)),
  };
}
