/**
 * "Every Mayhem game gets a Headliner" clips (26.21+): one band per game changes one rule.
 * The clip is a deck, one card per band with its name and rule, then all of them at a glance.
 *
 * Band names and rules are Riot's own client text (public/data/headliners.json, written by
 * scripts/build_headliners.py in every site language), quoted exactly and re-checked by qa.ts.
 * Nothing here ranks a band or says which to prefer. The colours are ours, one per band,
 * picked for the deck; they are not Riot's band artwork and imitate no logo.
 *
 * Timing sits on a half-second grid (120 BPM) so a sound added inside the app lands on the cuts.
 */

import { hasUnresolvedTokens, visualLength } from "./facts";
import { endSceneFor, htmlLangFor, type Locale, type Scene, type Storyboard, type StoryFact } from "./storyboards";

export type LocalizedText = Partial<Record<string, string>>;

export interface HeadlinerBandLike {
  id: string;
  title: LocalizedText;
  rule: LocalizedText;
  details?: LocalizedText;
  track?: number;
  trackRewards?: LocalizedText[];
}

export interface HeadlinersFileLike {
  channel: "latest" | "pbe";
  fetchedAt?: string;
  intro?: LocalizedText;
  bands: HeadlinerBandLike[];
}

export const HEADLINERS_FILE = "public/data/headliners.json";

/** A deck of fewer cards is not worth a viewer's time. */
export const MIN_BANDS = 4;

/** One colour per band, ours: it carries the card's glow, name and counter. */
export const BAND_COLORS: Record<string, string> = {
  kda: "#ff4fd8",
  pentakill: "#ff3b3b",
  heartsteel: "#ffb400",
  "true-damage": "#2ee6d6",
  "command-line": "#39ff8a",
  "cafe-cuties": "#ffb3c7",
  "space-groove": "#a66bff",
  "bee-band": "#ffd21f",
};

/** For a band this table has never seen: stable per id, never random. */
const SPARE_COLORS = ["#7fb2ff", "#ff8a4c", "#9bff6b", "#ff6bb3", "#5ce1ff"];

export function bandColor(id: string): string {
  if (BAND_COLORS[id]) return BAND_COLORS[id];
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SPARE_COLORS[h % SPARE_COLORS.length];
}

export interface BandFacts {
  id: string;
  /** The text shown and the field it was read from (`title.<locale>`, or `title.en` as a fallback). */
  title: { text: string; field: string };
  rule: { text: string; field: string };
}

export interface HeadlinerFacts {
  channel: "latest" | "pbe";
  bands: BandFacts[];
  /** Some text is shown in English because the locale has none. */
  fallbackText: boolean;
}

export type HeadlinersAssessment =
  | { ok: true; facts: HeadlinerFacts; score: number; notes: string[] }
  | { ok: false; reasons: string[] };

/** The longest rule a card can carry at the card's type size without shrinking into mush. */
const MAX_RULE_UNITS = 150;

function pick(text: LocalizedText | undefined, locale: Locale, key: "title" | "rule"): { text: string; field: string; fallback: boolean } | null {
  const own = text?.[locale]?.trim();
  if (own) return { text: own, field: `${key}.${locale}`, fallback: false };
  const en = text?.en?.trim();
  return en ? { text: en, field: `${key}.en`, fallback: true } : null;
}

export function assessHeadliners(file: HeadlinersFileLike | null | undefined, locale: Locale): HeadlinersAssessment {
  if (!file || !Array.isArray(file.bands) || !file.bands.length) {
    return { ok: false, reasons: ["no headliners.json (or no bands in it): nothing to show"] };
  }
  const bands: BandFacts[] = [];
  const dropped: string[] = [];
  let fallbackText = false;
  for (const band of file.bands) {
    const title = pick(band.title, locale, "title");
    const rule = pick(band.rule, locale, "rule");
    if (!title || !rule) {
      dropped.push(`${band.id}: no name or rule`);
      continue;
    }
    if (hasUnresolvedTokens(title.text) || hasUnresolvedTokens(rule.text)) {
      dropped.push(`${band.id}: text still has template debris`);
      continue;
    }
    if (visualLength(rule.text) > MAX_RULE_UNITS) {
      dropped.push(`${band.id}: rule too long for a card`);
      continue;
    }
    fallbackText ||= title.fallback || rule.fallback;
    bands.push({ id: band.id, title: { text: title.text, field: title.field }, rule: { text: rule.text, field: rule.field } });
  }
  if (bands.length < MIN_BANDS) {
    return { ok: false, reasons: [`only ${bands.length} usable band${bands.length === 1 ? "" : "s"} (needs ${MIN_BANDS})`, ...dropped] };
  }
  const notes = [...dropped.map((d) => `left out ${d}`)];
  if (file.channel === "pbe") notes.push("the file is from the PBE client: the clip says PBE and not final until a refresh brings the live client's text");
  if (fallbackText) notes.push("some text is shown in English: this locale has none in headliners.json");
  return { ok: true, facts: { channel: file.channel, bands, fallbackText }, score: bands.length * 4, notes };
}

interface Copy {
  kickerPbe: string;
  kickerLive: string;
  /** Hook lines (each inner array is one line of words) and the index of the word in the accent colour. */
  hook: string[][];
  accent: number;
  sub: (n: number) => string;
  label: string;
  recapKicker: string;
  recapTitle: (n: number) => string;
  endLine: string;
  prompt: string;
}

// Machine-written outside English; every non-English line needs a native read before posting.
// The Headliner term is the one the site's own pages use in each language.
const COPY: Record<Locale, Copy> = {
  en: {
    kickerPbe: "PBE · Not final",
    kickerLive: "Mayhem · Headliners",
    hook: [["Every"], ["Mayhem"], ["game"], ["gets", "a"], ["Headliner"]],
    accent: 5,
    sub: (n) => `${n} bands. One rule each. In Riot's words.`,
    label: "The rule",
    recapKicker: "Mayhem · Headliners",
    recapTitle: (n) => `All ${n} bands`,
    endLine: "Every band, every rule, in your language",
    prompt: "Which band did you get first?",
  },
  "zh-TW": {
    kickerPbe: "PBE · 非最終版本",
    kickerLive: "大混戰 · 主秀英雄",
    hook: [["每場", "大混戰"], ["都有一位"], ["主秀英雄"]],
    accent: 3,
    sub: (n) => `${n} 組樂團，各加一條規則，Riot 原文`,
    label: "規則",
    recapKicker: "大混戰 · 主秀英雄",
    recapTitle: (n) => `全部 ${n} 組樂團`,
    endLine: "每個樂團與規則，用你的語言看",
    prompt: "你先遇到哪個樂團？",
  },
  "zh-CN": {
    kickerPbe: "PBE · 非最终版本",
    kickerLive: "大乱斗 · 赛季之星",
    hook: [["每局", "乱斗"], ["都有一位"], ["赛季之星"]],
    accent: 3,
    sub: (n) => `${n} 支乐队，各加一条规则，Riot 原文`,
    label: "规则",
    recapKicker: "大乱斗 · 赛季之星",
    recapTitle: (n) => `全部 ${n} 支乐队`,
    endLine: "每支乐队与规则，用你的语言看",
    prompt: "你先遇到哪支乐队？",
  },
  ja: {
    kickerPbe: "PBE · 確定ではありません",
    kickerLive: "メイヘム · ヘッドライナー",
    hook: [["メイヘムは"], ["毎試合"], ["ヘッドライナー"]],
    accent: 2,
    sub: (n) => `${n}バンド、ルールは1つずつ。Riotの原文`,
    label: "ルール",
    recapKicker: "メイヘム · ヘッドライナー",
    recapTitle: (n) => `全${n}バンド`,
    endLine: "全バンドのルールを、あなたの言語で",
    prompt: "最初に当たったバンドは？",
  },
  ko: {
    kickerPbe: "PBE · 확정 아님",
    kickerLive: "아수라장 · 헤드라이너",
    hook: [["아수라장은"], ["매 게임"], ["헤드라이너"]],
    accent: 2,
    sub: (n) => `${n}개 밴드, 규칙은 하나씩. Riot 원문`,
    label: "규칙",
    recapKicker: "아수라장 · 헤드라이너",
    recapTitle: (n) => `전체 ${n}개 밴드`,
    endLine: "모든 밴드와 규칙을 내 언어로",
    prompt: "처음 만난 밴드는?",
  },
};

/** Beat grid: every duration is a multiple of half a second. */
const HOOK_SECONDS = 2.5;
const BAND_SECONDS = 2;
const RECAP_SECONDS = 3;
const END_SECONDS = 3.5;

const isCjk = (locale: Locale) => locale !== "en";

export function buildHeadlinersStoryboard(facts: HeadlinerFacts, locale: Locale): Storyboard {
  const c = COPY[locale];
  const n = facts.bands.length;
  const kicker = facts.channel === "pbe" ? c.kickerPbe : c.kickerLive;
  const scenes: Scene[] = [
    {
      type: "hook",
      dur: HOOK_SECONDS,
      kicker,
      lines: c.hook,
      accent: c.accent,
      sub: c.sub(n),
      color: bandColor("kda"),
      size: isCjk(locale) ? 84 : 96,
    },
  ];
  const storyFacts: StoryFact[] = [];
  facts.bands.forEach((band, i) => {
    scenes.push({
      type: "band",
      dur: BAND_SECONDS,
      kicker,
      index: i + 1,
      total: n,
      title: band.title.text,
      label: c.label,
      rule: band.rule.text,
      color: bandColor(band.id),
    });
    storyFacts.push(
      { source: { file: HEADLINERS_FILE, key: band.id, field: band.title.field }, value: band.title.text },
      { source: { file: HEADLINERS_FILE, key: band.id, field: band.rule.field }, value: band.rule.text },
    );
  });
  scenes.push({
    type: "bands",
    dur: RECAP_SECONDS,
    kicker: c.recapKicker,
    title: c.recapTitle(n),
    items: facts.bands.map((band) => ({ title: band.title.text, rule: band.rule.text, color: bandColor(band.id) })),
  });
  const end = endSceneFor(locale);
  if (end.type !== "end") throw new Error("the shared closing card is not an end scene");
  scenes.push({
    ...end,
    dur: END_SECONDS,
    line: c.endLine,
    cta: "wasfun.lol/headliners",
    ctaSize: 36,
    prompt: c.prompt,
    loop: true,
    color: bandColor("kda"),
  });
  return { locale, htmlLang: htmlLangFor(locale), fps: 30, scenes, facts: storyFacts };
}
