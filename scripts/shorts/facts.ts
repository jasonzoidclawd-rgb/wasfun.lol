/**
 * Facts for the short-video pipeline: what a clip may say, where each claim comes
 * from, and whether the data holds enough to say anything worth a viewer's time.
 *
 * A candidate is "ready" only when its source text is complete (no unresolved
 * @values@ or {{tokens}}), fits a short, and carries enough information. Anything
 * else is "blocked" with the reasons, so a thin clip is never made by accident.
 * Every fact keeps a `source` pointer that qa.ts re-checks against the data file.
 */

import type { Locale, Rarity } from "./storyboards";

/** Shown description limit for one short, in width units (about 18 s of reading at the sizes used). */
export const MAX_SHORT_CHARS = 320;
/** Below this there is nothing to explain. */
export const MIN_INFO_CHARS = 40;

/** Text width in Latin-character units: CJK characters are drawn twice as wide. */
export function visualLength(text: string): number {
  let units = 0;
  for (const ch of text) units += /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 2 : 1;
  return units;
}

export interface FactSource {
  file: string;
  key: string;
  field: string;
}

export interface TextRun {
  text: string;
  num?: boolean;
}

const NUMBER = /\d+(?:\.\d+)?(?:\s?[–-]\s?\d+(?:\.\d+)?)?%?/g;

/** Splits text into plain and number runs (ranges and percentages stay whole); joining the runs gives the text back. */
export function splitRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  let last = 0;
  for (const match of text.matchAll(NUMBER)) {
    const start = match.index ?? 0;
    if (start > last) runs.push({ text: text.slice(last, start) });
    runs.push({ text: match[0], num: true });
    last = start + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs;
}

/** Sentence split that leaves decimals and "e.g." alone; CJK sentences end at 。！？ with no space after. */
export function splitSentences(text: string): string[] {
  const pieces = text.split(/(?<=[。！？])/u).filter((piece) => piece.trim());
  return pieces.flatMap(splitLatinSentences);
}

function splitLatinSentences(text: string): string[] {
  const out: string[] = [];
  let current = "";
  const parts = text.trim().split(/(\s+)/);
  for (let i = 0; i < parts.length; i++) {
    current += parts[i];
    const word = parts[i];
    if (/^\s+$/.test(word)) continue;
    const next = parts.slice(i + 1).find((p) => !/^\s+$/.test(p));
    if (/[.!?]["')\]]?$/.test(word) && !/\b(?:e\.g|i\.e|vs)\.$/i.test(word) && (next === undefined || /^[A-Z0-9"'(\[]/.test(next))) {
      out.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

const HOLES: RegExp[] = [
  /@[^@\s][^@]*@/, // @DamageAmp*100@
  /\{\{[^}]*\}\}/, // {{SpellName}}
  /<\/?[a-zA-Z][^>]*>/, // <b>
  /(?:^|\s)%(?!\w)/, // "by % for": a number dropped before the sign
  /\(\s+[a-z]/i, // "( seconds Cooldown)"
  /\bfor\s+seconds?\b/i, // "for seconds": a duration dropped
  /[「」『』]/, // the wiki's template corner brackets around a computed value
];

/** True when the text still has template debris, so printing it would show a hole. */
export function hasUnresolvedTokens(text: string): boolean {
  return HOLES.some((pattern) => pattern.test(text));
}

/** Value tokens become X and markup is dropped (for text diffs where the numbers are not published yet). */
export function maskTokens(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/%i:[A-Za-z0-9_]+%/g, "")
    .replace(/@[^@\s][^@]*@/g, "X")
    .replace(/\s+/g, " ")
    .trim();
}

export interface DiffOp {
  type: "same" | "del" | "add";
  text: string;
}

/** Word-level diff (longest common subsequence); adjacent ops of one type are merged. */
export function diffWords(before: string, after: string): DiffOp[] {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const ops: DiffOp[] = [];
  const push = (type: DiffOp["type"], word: string) => {
    const last = ops[ops.length - 1];
    if (last && last.type === type) last.text += ` ${word}`;
    else ops.push({ type, text: word });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push("same", a[i]);
      i++;
      j++;
    } else if (j < b.length && (i === a.length || lcs[i][j + 1] >= lcs[i + 1][j])) {
      push("add", b[j++]);
    } else {
      push("del", a[i++]);
    }
  }
  // A replaced span reads best as the removal first, then the addition.
  for (let k = 0; k < ops.length - 1; k++) {
    if (ops[k].type === "add" && ops[k + 1].type === "del") [ops[k], ops[k + 1]] = [ops[k + 1], ops[k]];
  }
  return ops;
}

/**
 * Keeps `words` words of unchanged text around each change and elides the rest with "…",
 * so a long tooltip shows only the part that moved.
 */
export function contextOps(ops: DiffOp[], words: number): DiffOp[] {
  const out: DiffOp[] = [];
  ops.forEach((op, index) => {
    if (op.type !== "same") {
      out.push(op);
      return;
    }
    const w = op.text.split(/\s+/);
    const first = index === 0;
    const last = index === ops.length - 1;
    if (first && last) return void out.push(op); // identical text: nothing to elide around
    if (first) {
      if (w.length > words) out.push({ type: "same", text: "…" });
      out.push({ type: "same", text: w.slice(-words).join(" ") });
    } else if (last) {
      out.push({ type: "same", text: w.slice(0, words).join(" ") });
      if (w.length > words) out.push({ type: "same", text: "…" });
    } else if (w.length > words * 2) {
      out.push({ type: "same", text: w.slice(0, words).join(" ") }, { type: "same", text: "…" }, { type: "same", text: w.slice(-words).join(" ") });
    } else {
      out.push(op);
    }
  });
  return out;
}

// ------------------------------------------------------------------ direction

/** Stats where a smaller number is the buff. */
const LOWER_IS_BETTER = /cooldown|cost|mana(?:cost)?|delay|windup|castTime/i;

export type Direction = "buff" | "nerf" | "adjusted";

/** Buff, nerf or a mixed adjustment from the numbers alone; ranks that did not change are ignored. */
export function classifyDirection(label: string, before: number[], after: number[]): Direction {
  const lowerIsBetter = LOWER_IS_BETTER.test(label);
  let up = 0;
  let down = 0;
  const n = Math.min(before.length, after.length);
  for (let i = 0; i < n; i++) {
    if (after[i] > before[i]) up++;
    else if (after[i] < before[i]) down++;
  }
  if (up && down) return "adjusted";
  if (!up && !down) return "adjusted";
  const increased = up > 0;
  return increased === !lowerIsBetter ? "buff" : "nerf";
}

// ------------------------------------------------------------ augment explainer

export interface AugmentRowLike {
  slug: string;
  name: string;
  rarity: string;
  augmentId?: string | number;
  icon?: string;
  type?: string;
  kit_tags?: string[];
  availability?: { status?: string };
  wikiDescription?: string;
  [key: string]: unknown;
}

export interface ExplainerFacts {
  kind: "augment-explainer";
  slug: string;
  /** English name (stable); `displayName` is the clip locale's. */
  name: string;
  displayName: string;
  rarity: Rarity;
  type: string | null;
  kitTags: string[];
  /** Key of the downloaded icon (`public/assets/icons/aug/<augmentId>.png`), when the row has one. */
  augmentId: string | null;
  icon: string | null;
  /** Locale of `text`; differs from the clip locale when the localized text was unusable. */
  textLocale: Locale;
  fallbackText: boolean;
  text: string;
  sentences: string[];
  cooldownSeconds: number | null;
  source: FactSource;
}

export type Assessment<T> =
  | { ok: true; facts: T; score: number; notes: string[] }
  | { ok: false; reasons: string[] };

const DESCRIPTION_KEY: Record<Locale, string> = {
  en: "wikiDescription",
  "zh-TW": "description_zh_TW",
  "zh-CN": "description_zh_CN",
  ja: "description_ja",
  ko: "description_ko",
};

const NAME_KEY: Record<Locale, string | null> = {
  en: null,
  "zh-TW": "name_zh_TW",
  "zh-CN": "name_zh_CN",
  ja: "name_ja",
  ko: "name_ko",
};

function localizedName(augment: AugmentRowLike, locale: Locale): string {
  const key = NAME_KEY[locale];
  const value = key ? augment[key] : null;
  return typeof value === "string" && value ? value : augment.name;
}

const RARITIES = new Set(["silver", "gold", "prismatic"]);

function cooldownOf(text: string): number | null {
  const match = /(\d+(?:\.\d+)?)\s*(?:second\s+cooldown|seconds?\s+cooldown)/i.exec(text);
  return match ? Number(match[1]) : null;
}

/** Whether one augment can carry an explainer clip in this locale, and how informative it is. */
export function assessAugmentExplainer(augment: AugmentRowLike, locale: Locale): Assessment<ExplainerFacts> {
  const reasons: string[] = [];
  const notes: string[] = [];
  if (augment.availability?.status !== "confirmed_live") {
    return { ok: false, reasons: [`not live (status: ${augment.availability?.status ?? "unknown"})`] };
  }
  if (!RARITIES.has(augment.rarity)) reasons.push(`unknown rarity "${augment.rarity}"`);

  // Prefer the clip's own language when its text is complete, else English with a note.
  let field = DESCRIPTION_KEY[locale];
  let text = typeof augment[field] === "string" ? (augment[field] as string).trim() : "";
  let textLocale: Locale = locale;
  let fallback = false;
  if (locale !== "en" && (!text || hasUnresolvedTokens(text))) {
    notes.push(text ? `${locale} text has unresolved values; using English` : `no ${locale} text; using English`);
    field = DESCRIPTION_KEY.en;
    text = typeof augment[field] === "string" ? (augment[field] as string).trim() : "";
    textLocale = "en";
    fallback = true;
  }
  if (!text) reasons.push(`no ${textLocale} description`);
  else {
    if (hasUnresolvedTokens(text)) reasons.push(`unresolved values in the ${textLocale} description`);
    const width = visualLength(text);
    if (width < MIN_INFO_CHARS) reasons.push(`too little text (${width} width units)`);
    if (width > MAX_SHORT_CHARS) reasons.push(`too long for a short (${width} width units)`);
  }
  if (reasons.length) return { ok: false, reasons };

  const numbers = new Set(splitRuns(text).filter((r) => r.num).map((r) => r.text));
  const score = Math.min(visualLength(text), 300) / 10 + 6 * numbers.size - (fallback ? 10 : 0);
  return {
    ok: true,
    score,
    notes,
    facts: {
      kind: "augment-explainer",
      slug: augment.slug,
      name: augment.name,
      displayName: localizedName(augment, locale),
      rarity: augment.rarity as Rarity,
      type: typeof augment.type === "string" ? augment.type : null,
      kitTags: augment.kit_tags ?? [],
      augmentId: augment.augmentId === undefined ? null : String(augment.augmentId),
      icon: augment.icon ?? null,
      textLocale,
      fallbackText: fallback,
      text,
      sentences: splitSentences(text),
      cooldownSeconds: textLocale === "en" ? cooldownOf(text) : null,
      source: { file: "public/data/augments.json", key: augment.slug, field },
    },
  };
}

export interface Candidate {
  id: string;
  format: "augment-explainer" | "reword" | "patch-day" | "pbe-new" | "headliners";
  label: string;
  ready: boolean;
  score: number;
  reasons: string[];
  notes: string[];
}

/** Every live augment as a candidate (augments that are not live are not candidates at all): ready ones by score then slug, blocked ones after with their reasons. */
export function rankAugmentExplainers(
  rows: AugmentRowLike[],
  locale: Locale,
  options: { exclude?: ReadonlySet<string> } = {},
): Candidate[] {
  const candidates = rows
    .filter((row) => !options.exclude?.has(row.slug))
    .filter((row) => row.availability?.status === "confirmed_live")
    .map((row): Candidate => {
      const result = assessAugmentExplainer(row, locale);
      return result.ok
        ? { id: `augment:${row.slug}`, format: "augment-explainer", label: row.name, ready: true, score: result.score, reasons: [], notes: result.notes }
        : { id: `augment:${row.slug}`, format: "augment-explainer", label: row.name, ready: false, score: 0, reasons: result.reasons, notes: [] };
    });
  return candidates.sort(
    (x, y) => Number(y.ready) - Number(x.ready) || y.score - x.score || x.id.localeCompare(y.id),
  );
}
