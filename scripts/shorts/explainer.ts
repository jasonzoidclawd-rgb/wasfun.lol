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

/** How fast the words appear, in width units (CJK = 2) per second: about 300 words a minute, quick enough that nobody waits on the text. */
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

const round2 = (x: number) => Number(x.toFixed(2));
/** The next half-second at or after `x`. */
const onBeat = (x: number) => Math.ceil(x * 2 - 1e-6) / 2;

const figures = (text: string) => [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

/** A figure that measures time or distance: counting it up celebrates the least interesting number in the text. */
const UNIT_AFTER = /^\s*(?:seconds?|secs?|units?|秒|초|단위|単位|单位|單位|ユニット)/i;
const followedByUnit = (runs: StageRun[], i: number) => UNIT_AFTER.test(runs[i + 1]?.text ?? "");

/** True when run `i` sits inside a bracket opened earlier in the line: "(+ 35% bonus AD)" is a scaling of something else, not a figure of its own. */
const insideBrackets = (runs: StageRun[], i: number) => {
  const before = runs.slice(0, i).map((r) => r.text).join("");
  return (before.match(/\(/g) ?? []).length > (before.match(/\)/g) ?? []).length;
};

/**
 * Marks the figures that count up: ranges and two-digit plain numbers (never durations or distances), at most two
 * per line; the headline falls back to its first number. A sentence left with none counts its own percentages
 * (a stat like "25% critical strike chance"), never a percentage in a bracket, so the clip keeps moving after the first sentence.
 */
function markCounts(runs: StageRun[], headline: boolean): StageRun[] {
  const isBig = (r: StageRun, i: number) =>
    r.num && !followedByUnit(runs, i) && (/\d\s?[–-]\s?\d/.test(r.text) || (!r.text.includes("%") && Math.max(...figures(r.text)) >= 10));
  const chosen = runs
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => isBig(r, i))
    .sort((a, b) => Math.max(...figures(b.r.text)) - Math.max(...figures(a.r.text)))
    .slice(0, MAX_COUNTED_PER_LINE)
    .map(({ i }) => i);
  if (!chosen.length && headline) {
    const first = runs.findIndex((r, i) => r.num && !followedByUnit(runs, i));
    if (first >= 0) chosen.push(first);
  }
  if (!chosen.length) {
    const percents = runs
      .map((r, i) => ({ r, i }))
      .filter(({ r, i }) => r.num && r.text.includes("%") && !insideBrackets(runs, i))
      .slice(0, MAX_COUNTED_PER_LINE)
      .map(({ i }) => i);
    chosen.push(...percents);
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

  const stacks = stackCount(facts.sentences);
  const headlined = visualLength(facts.sentences[0] ?? "") <= HEADLINE_MAX_UNITS;
  let pips: { count: number; line: number; at: number } | undefined;
  let cursor = FIRST_LINE_AT;
  let lastEnd = 0;
  const lines: StageLine[] = [];
  for (const [index, sentence] of facts.sentences.entries()) {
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
