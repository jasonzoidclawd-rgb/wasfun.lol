/**
 * "What does this augment do?" clips: the augment's art, its exact in-game text
 * (numbers highlighted) and the few structured facts that sit next to it
 * (rarity, type, cooldown, kit tags). Quoted text is never reworded, so every
 * number on screen is a number in the data.
 *
 * Rules every clip follows (owner decision 2026-10-10): no win rates, pick rates,
 * tier letters or "take this" lines. This format has none by construction: it only
 * quotes the description.
 */

import { splitRuns, visualLength, type ExplainerFacts } from "./facts";
import { endSceneFor, htmlLangFor, type Chip, type Locale, type Scene, type Storyboard } from "./storyboards";

export interface ExplainerLabels {
  rarity: Record<string, string>;
  kitTag: Record<string, string>;
  /** `augList.type_quest` / `type_ability`; standalone augments have no type chip. */
  types: Record<string, string>;
  cooldown: string;
}

interface Copy {
  kicker: string;
  hook: (name: string) => string[];
  label: string;
  fallbackNote: string;
}

// Machine-written outside English; every non-English line needs a native read before posting.
const COPY: Record<Locale, Copy> = {
  en: {
    kicker: "Mayhem augment",
    hook: (name) => ["What does", name, "do?"],
    label: "What it does",
    fallbackNote: "Text shown in English.",
  },
  "zh-TW": {
    kicker: "大混戰增幅",
    hook: (name) => [name, "有什麼效果？"],
    label: "效果說明",
    fallbackNote: "效果文字為英文",
  },
  "zh-CN": {
    kicker: "乱斗强化符文",
    hook: (name) => [name, "有什么效果？"],
    label: "效果说明",
    fallbackNote: "效果文字为英文",
  },
  ja: {
    kicker: "メイヘム オーグメント",
    hook: (name) => [name, "の効果は？"],
    label: "効果",
    fallbackNote: "効果テキストは英語です",
  },
  ko: {
    kicker: "아수라장 증강",
    hook: (name) => [name, "효과는?"],
    label: "효과",
    fallbackNote: "효과 설명은 영어입니다",
  },
};

/** Reading speed used to time the beats, in width units (CJK = 2) per second. */
const READ_UNITS_PER_SECOND = 24;
const READ_BASE_SECONDS = 0.9;
const HOLD_AFTER_LAST_BEAT = 2.2;
const HERO_SECONDS = 2.4;
const MAX_TAG_CHIPS = 3;

const readSeconds = (sentence: string) => READ_BASE_SECONDS + visualLength(sentence) / READ_UNITS_PER_SECOND;

export function buildAugmentExplainerStoryboard(
  facts: ExplainerFacts,
  locale: Locale,
  labels: ExplainerLabels,
): Storyboard {
  const c = COPY[locale];
  const art = { kind: "aug" as const, id: facts.augmentId ?? facts.slug, url: facts.icon, alt: facts.name };

  const chips: Chip[] = [{ text: labels.rarity[facts.rarity] ?? facts.rarity, tone: facts.rarity }];
  const typeLabel = facts.type ? labels.types[facts.type] : undefined;
  if (typeLabel) chips.push({ text: typeLabel, tone: "neutral" });
  if (facts.cooldownSeconds !== null) chips.push({ text: `${labels.cooldown} ${facts.cooldownSeconds}s`, tone: "neutral" });
  for (const tag of facts.kitTags.slice(0, MAX_TAG_CHIPS)) {
    const text = labels.kitTag[tag];
    if (text) chips.push({ text, tone: "neutral" });
  }

  const hook = c.hook(facts.displayName);
  const accent = hook.indexOf(facts.displayName);

  let at = 0.5;
  const beats = facts.sentences.map((sentence) => {
    const beat = { runs: splitRuns(sentence), at: Number(at.toFixed(2)) };
    at += readSeconds(sentence);
    return beat;
  });
  const explainDur = Math.max(6, Number((at + HOLD_AFTER_LAST_BEAT).toFixed(1)));

  const scenes: Scene[] = [
    {
      type: "hero",
      dur: HERO_SECONDS,
      kicker: c.kicker,
      art,
      rarity: facts.rarity,
      lines: hook,
      accent,
      chips: chips.slice(0, 1),
      size: locale === "en" ? 72 : 56,
    },
    {
      type: "explain",
      dur: explainDur,
      kicker: c.kicker,
      art,
      rarity: facts.rarity,
      name: facts.displayName,
      chips,
      label: c.label,
      beats,
      ...(facts.fallbackText ? { note: c.fallbackNote } : {}),
    },
    endSceneFor(locale),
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
