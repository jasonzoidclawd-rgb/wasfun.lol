/**
 * "What does this augment do?" clips: the augment's art in colour, its exact in-game text read
 * along at reading pace (every word lights as it is reached), the big figures counting up, and
 * a stack count as pips when the text says "up to N" stacks. Quoted text is never reworded, so
 * every number on screen is a number in the data.
 *
 * Rules every clip follows (owner decision 2026-10-10): no win rates, pick rates,
 * tier letters or "take this" lines. This format has none by construction: it only
 * quotes the description. The rarity colour is the game's own (the same one the site's
 * rings use), not a grade.
 *
 * Timing sits on a half-second grid (120 BPM): scene lengths and the moment each line
 * starts are multiples of 0.5 s, so a sound added inside the app lands on the cuts.
 */

import { splitRuns, visualLength, type ExplainerFacts } from "./facts";
import { endSceneFor, htmlLangFor, type Chip, type Locale, type Rarity, type Scene, type StageLine, type StageRun, type Storyboard } from "./storyboards";

export interface ExplainerLabels {
  rarity: Record<string, string>;
  kitTag: Record<string, string>;
  /** `augList.type_quest` / `type_ability`; standalone augments have no type chip. */
  types: Record<string, string>;
  cooldown: string;
}

interface Copy {
  kicker: string;
  endLine: string;
  prompt: string;
}

// Machine-written outside English; every non-English line needs a native read before posting.
const COPY: Record<Locale, Copy> = {
  en: {
    kicker: "Mayhem augment",
    endLine: "Every augment, in your language",
    prompt: "Which augment do you want explained next?",
  },
  "zh-TW": {
    kicker: "大混戰增幅",
    endLine: "每個增幅，用你的語言看",
    prompt: "下一個想看哪個增幅？",
  },
  "zh-CN": {
    kicker: "乱斗强化符文",
    endLine: "每个强化符文，用你的语言看",
    prompt: "下一个想看哪个强化符文？",
  },
  ja: {
    kicker: "メイヘム オーグメント",
    endLine: "すべてのオーグメントを、あなたの言語で",
    prompt: "次はどのオーグメントを見たい？",
  },
  ko: {
    kicker: "아수라장 증강",
    endLine: "모든 증강을 내 언어로",
    prompt: "다음에 보고 싶은 증강은?",
  },
};

/** The game's own rarity colours (the ones the site's rings use). */
const RARITY_COLORS: Record<Rarity, string> = {
  silver: "#cbd5e1",
  gold: "#ffd700",
  prismatic: "#c896ff",
};

/** How fast the words light, in width units (CJK = 2) per second. The whole sentence is already on screen, dimmed, so a viewer can read ahead. */
const READ_UNITS_PER_SECOND = 30;
const MIN_READ_SECONDS = 1;
const LINE_GAP_SECONDS = 0.25;
const HOLD_AFTER_LAST_LINE = 1;
const FIRST_LINE_AT = 0.5;
const HERO_SECONDS = 1.5;
const END_SECONDS = 2.5;
const PIP_STEP_SECONDS = 0.5;
const MAX_COUNTED_PER_LINE = 2;
const MAX_TAG_CHIPS = 3;
const MIN_PIPS = 2;
const MAX_PIPS = 8;
/** A headline is set at 1.5x body size: past about three lines it is a wall of grey text, not a hook. Width units, CJK = 2. */
const HEADLINE_MAX_UNITS = 56;

/** A beat longer than this is a wall of text that crawls; it is cut at a clause. Width units, CJK = 2. */
const BEAT_MAX_UNITS = 96;
/** No fragment shorter than this: "In return," alone is not a beat. */
const BEAT_MIN_UNITS = 24;
/** Words a clause can start at when there is no punctuation to cut on (English text only). */
const CLAUSE_WORDS = /\s(?=(?:that|which|when|while|and|then|or)\s)/g;

const round2 = (x: number) => Number(x.toFixed(2));
/** The next half-second at or after `x`. */
const onBeat = (x: number) => Math.ceil(x * 2 - 1e-6) / 2;

const figures = (text: string) => [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

/** Marks the figures that count up: ranges and two-digit plain numbers (never percentages), at most two per line; the headline falls back to its first number. */
function markCounts(runs: StageRun[], headline: boolean): StageRun[] {
  const isBig = (r: StageRun) => r.num && (/\d\s?[–-]\s?\d/.test(r.text) || (!r.text.includes("%") && Math.max(...figures(r.text)) >= 10));
  const chosen = runs
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => isBig(r))
    .sort((a, b) => Math.max(...figures(b.r.text)) - Math.max(...figures(a.r.text)))
    .slice(0, MAX_COUNTED_PER_LINE)
    .map(({ i }) => i);
  if (!chosen.length && headline) {
    const first = runs.findIndex((r) => r.num);
    if (first >= 0) chosen.push(first);
  }
  return runs.map((r, i) => (chosen.includes(i) ? { ...r, count: true } : r));
}

/** "... a stack, up to 4." -> 4 stacks. A bigger number after "up to" is a value, not a stack count. */
function stackCount(sentences: string[]): { count: number; line: number } | null {
  for (let line = 0; line < sentences.length; line++) {
    if (!/\bstacks?\b/i.test(sentences[line])) continue;
    const match = /\bup to (\d+)\b(?!\s?[–-]\s?\d)/i.exec(sentences[line]);
    const count = match ? Number(match[1]) : 0;
    if (count >= MIN_PIPS && count <= MAX_PIPS) return { count, line };
  }
  return null;
}

/**
 * Cuts one long sentence into beats at clause boundaries, outside brackets, so a reader is never
 * handed a seven-line block. Nothing is reworded: the beats joined by a space are the sentence.
 * Cut points, best first: after a comma, semicolon or colon (and the CJK forms); before a relative
 * or joining word. The cut nearest the middle wins.
 */
export function breakLong(sentence: string): string[] {
  const text = sentence.trim();
  if (visualLength(text) <= BEAT_MAX_UNITS) return [text];

  const depth: number[] = [];
  let level = 0;
  for (const ch of text) {
    if ("(（".includes(ch)) level++;
    depth.push(level);
    if (")）".includes(ch)) level = Math.max(0, level - 1);
  }
  // `cut` is where the first part ends, `skip` how much separator is dropped.
  const options: { cut: number; skip: number; penalty: number }[] = [];
  for (const m of text.matchAll(/[,;:](?=\s)/g)) options.push({ cut: m.index + 1, skip: 1, penalty: 0 });
  for (const m of text.matchAll(/[，；：、]/g)) options.push({ cut: m.index + 1, skip: 0, penalty: 0 });
  for (const m of text.matchAll(CLAUSE_WORDS)) options.push({ cut: m.index, skip: 1, penalty: 25 });

  let best: { first: string; rest: string; cost: number } | null = null;
  for (const { cut, skip, penalty } of options) {
    if (depth[cut - 1] > 0) continue; // inside a bracket
    const first = text.slice(0, cut).trim();
    const rest = text.slice(cut + skip).trim();
    const a = visualLength(first);
    const b = visualLength(rest);
    if (a < BEAT_MIN_UNITS || b < BEAT_MIN_UNITS) continue;
    const cost = Math.abs(a - b) + penalty;
    if (!best || cost < best.cost) best = { first, rest, cost };
  }
  return best ? [...breakLong(best.first), ...breakLong(best.rest)] : [text];
}

export function buildAugmentExplainerStoryboard(
  facts: ExplainerFacts,
  locale: Locale,
  labels: ExplainerLabels,
): Storyboard {
  const c = COPY[locale];
  const art = { kind: "aug" as const, id: facts.augmentId ?? facts.slug, url: facts.icon, alt: facts.name };
  const color = RARITY_COLORS[facts.rarity];

  const chips: Chip[] = [{ text: labels.rarity[facts.rarity] ?? facts.rarity, tone: facts.rarity }];
  const typeLabel = facts.type ? labels.types[facts.type] : undefined;
  if (typeLabel) chips.push({ text: typeLabel, tone: "neutral" });
  if (facts.cooldownSeconds !== null) chips.push({ text: `${labels.cooldown} ${facts.cooldownSeconds}s`, tone: "neutral" });
  for (const tag of facts.kitTags.slice(0, MAX_TAG_CHIPS)) {
    const text = labels.kitTag[tag];
    if (text) chips.push({ text, tone: "neutral" });
  }

  // One line per clause-sized beat: a sentence that would crawl across seven lines is cut where it breathes.
  const beatsBySentence = facts.sentences.map(breakLong);
  const beats = beatsBySentence.flat();
  const stacked = stackCount(facts.sentences);
  // The pips sit under the beat that says "up to N" (the sentence's first beat when it was cut elsewhere).
  const stacks = stacked && {
    count: stacked.count,
    line:
      beatsBySentence.slice(0, stacked.line).reduce((n, parts) => n + parts.length, 0) +
      Math.max(0, beatsBySentence[stacked.line].findIndex((beat) => new RegExp(`\\bup to ${stacked.count}\\b`, "i").test(beat))),
  };
  const headlined = visualLength(beats[0] ?? "") <= HEADLINE_MAX_UNITS;
  let pips: { count: number; line: number; at: number } | undefined;
  let cursor = FIRST_LINE_AT;
  let lastEnd = 0;
  const lines: StageLine[] = [];
  for (const [index, sentence] of beats.entries()) {
    const at = onBeat(cursor);
    const read = round2(Math.max(MIN_READ_SECONDS, visualLength(sentence) / READ_UNITS_PER_SECOND));
    let end = at + read;
    if (stacks && stacks.line === index) {
      pips = { count: stacks.count, line: index, at: at + PIP_STEP_SECONDS };
      end = Math.max(end, pips.at + (stacks.count - 1) * PIP_STEP_SECONDS + 0.25);
    }
    lastEnd = end;
    cursor = end + LINE_GAP_SECONDS;
    const headline = headlined && index === 0;
    lines.push({ runs: markCounts(splitRuns(sentence), headline), at, read, ...(headline ? { headline: true } : {}) });
  }
  // Six seconds at least: with the hero and closing card that keeps even a one-line text inside the 10 s a short needs.
  const stageDur = Math.max(6, onBeat(lastEnd + HOLD_AFTER_LAST_LINE));

  const end = endSceneFor(locale);
  if (end.type !== "end") throw new Error("the shared closing card is not an end scene");

  const scenes: Scene[] = [
    {
      type: "hero",
      dur: HERO_SECONDS,
      kicker: c.kicker,
      art,
      rarity: facts.rarity,
      lines: [facts.displayName],
      accent: 0,
      chips: chips.slice(0, 1),
      size: locale === "en" ? 104 : 84,
      big: true,
      color,
    },
    {
      type: "stage",
      dur: stageDur,
      kicker: c.kicker,
      art,
      rarity: facts.rarity,
      name: facts.displayName,
      chips,
      lines,
      ...(pips ? { pips } : {}),
      color,
    },
    {
      ...end,
      dur: END_SECONDS,
      line: c.endLine,
      cta: "wasfun.lol/augments",
      ctaSize: 36,
      prompt: c.prompt,
      loop: true,
      color,
    },
  ];

  return {
    id: `augment:${facts.slug}`,
    locale,
    htmlLang: htmlLangFor(locale),
    fps: 30,
    scenes,
    facts: [{ source: facts.source, value: facts.text }],
  };
}
