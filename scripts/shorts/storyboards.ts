/**
 * Storyboards for the short-video renderer (render-short.mjs): pure builders that
 * turn site data into a scene list. Two formats:
 *   - PBE preview: new / missing / reworded Mayhem augments from pbe-preview.json
 *   - Patch day:   champion, augment and item changes from patch-notes.json
 *
 * Rules every clip follows (owner decision 2026-10-10, docs in the playbook):
 *   - no augment win rates, pick rates, tier letters or "take this" lines
 *   - no counts of new augments (sources disagree before release day)
 *   - the end card carries the Riot disclaimer and the site
 * Copy outside English is machine-written and needs a native read before posting.
 */

export type Locale = "en" | "zh-TW" | "zh-CN" | "ja" | "ko";
export const LOCALES: readonly Locale[] = ["en", "zh-TW", "zh-CN", "ja", "ko"];

import { classifyDirection, type DiffOp, type Direction } from "./facts";
import { isMayhemItemId } from "../../src/lib/items/catalog";

export type Rarity = "silver" | "gold" | "prismatic";
export type TagKind = "new" | "gone" | "changed";

export interface ListItem {
  name: string;
  /** Muted line under the name: rarity, field label, item stat. */
  sub?: string;
  /** Right-hand value such as "24–14 → 24–16"; replaces the tag when set. */
  value?: string;
  tag?: string;
  tagKind?: TagKind;
  rarity?: Rarity | null;
  /** Icon shown at the start of the row. */
  art?: ArtRef | null;
  /** Buff or nerf as read from the numbers, and its label in the clip's language. */
  direction?: Direction;
  directionLabel?: string;
}

/** Art is named, not linked: the renderer resolves it from the downloaded icon folder first, then `url`. */
export interface ArtRef {
  kind: "aug" | "champ" | "item";
  id: string;
  url?: string | null;
  alt: string;
}

export type ChipTone = "silver" | "gold" | "prismatic" | "neutral" | "buff" | "nerf";
export interface Chip {
  text: string;
  tone?: ChipTone;
}

/** A run of game text; `num` runs are drawn highlighted. */
export interface RunText {
  text: string;
  num?: boolean;
}

/** A number run the clip makes count up from zero when its word lights. */
export interface StageRun extends RunText {
  count?: boolean;
}

/** One quoted sentence of a stage scene. */
export interface StageLine {
  runs: StageRun[];
  /** Seconds into the scene when the first word lights (always on the half-second beat). */
  at: number;
  /** Seconds the words take to light, first to last. */
  read: number;
  /** The first sentence, drawn large. */
  headline?: boolean;
}

/** One claim on screen and the data file it was read from; qa.ts re-checks it against that file. */
export interface StoryFact {
  source: { file: string; key: string; field: string };
  /** The exact text the clip quotes from that field. */
  value: string;
}

export type Scene =
  | { type: "title"; dur: number; kicker: string; lines: string[]; sub?: string; size?: number }
  | {
      type: "hero";
      dur: number;
      kicker: string;
      art: ArtRef | null;
      rarity: Rarity | null;
      lines: string[];
      /** Index of the line drawn in the accent colour. */
      accent?: number;
      chips?: Chip[];
      size?: number;
      /** Big layout: a 290 px art tile and the name at poster size, on a card in the subject colour. */
      big?: boolean;
      /** Subject colour of the card (the augment's rarity colour for an explainer). */
      color?: string;
    }
  | {
      type: "diff";
      dur: number;
      kicker: string;
      art: ArtRef | null;
      rarity: Rarity | null;
      name: string;
      chips: Chip[];
      beforeLabel: string;
      afterLabel: string;
      /** Quoted game text: unchanged and removed words. */
      before: DiffOp[];
      /** Unchanged and added words. */
      after: DiffOp[];
      /** Seconds into the scene when the "after" panel appears. */
      afterAt: number;
      note?: string;
    }
  | {
      type: "explain";
      dur: number;
      kicker: string;
      art: ArtRef | null;
      rarity: Rarity | null;
      name: string;
      chips: Chip[];
      label: string;
      /** Quoted game text, one sentence per beat, revealed in order at `at` seconds. */
      beats: { runs: RunText[]; at: number }[];
      note?: string;
    }
  | {
      /**
       * An augment's quoted text read along at reading pace: every word lights as it is reached, the
       * first sentence is the headline, the big figures count up, and a stack count can light pips.
       */
      type: "stage";
      dur: number;
      kicker: string;
      art: ArtRef | null;
      rarity: Rarity | null;
      name: string;
      chips: Chip[];
      lines: StageLine[];
      /** One pip per stack of an "up to N" stack, lit on the beat after `lines[line]` starts. */
      pips?: { count: number; line: number; at: number };
      color: string;
      note?: string;
    }
  | { type: "list"; dur: number; kicker: string; title: string; items: ListItem[]; note?: string; size?: number }
  | {
      type: "site";
      dur: number;
      path: string;
      from?: string;
      offset?: number;
      scroll?: number;
      hide?: string[];
      /** Extra CSS for the captured page (applied with !important by the caller's own rules). */
      css?: string;
      captionKicker?: string;
      caption?: string;
    }
  | {
      /** Word-by-word headline on a plain card, the first frame of a clip. Each inner array is one line. */
      type: "hook";
      dur: number;
      kicker: string;
      lines: string[][];
      /** Index (across all words, in reading order) of the word drawn in the subject colour. */
      accent?: number;
      sub?: string;
      color: string;
      size?: number;
    }
  | {
      /** One card of a deck: the counter, a name in the subject colour and a quoted rule. */
      type: "band";
      dur: number;
      kicker: string;
      index: number;
      total: number;
      title: string;
      label: string;
      rule: string;
      color: string;
    }
  | {
      /** The whole deck at a glance: every name with its rule. */
      type: "bands";
      dur: number;
      kicker: string;
      title: string;
      items: { title: string; rule: string; color: string }[];
    }
  | {
      type: "end";
      dur: number;
      kicker?: string;
      line: string;
      cta: string;
      disclaimer: string;
      size?: number;
      /** Font size of the link pill; long links need less than the default 46. */
      ctaSize?: number;
      /** A question under the link that invites a comment (never advice). */
      prompt?: string;
      /** Fade the card out at the end so the last frame matches the first one of a hook clip. */
      loop?: boolean;
      /** Subject colour of the card (the hook's, so a looping clip ends where it began). */
      color?: string;
    };

export interface Storyboard {
  locale: Locale;
  htmlLang: string;
  fps: number;
  /** A site page the scenes sit on; omitted for clips made only of cards (no running site needed). */
  shellPath?: string;
  scenes: Scene[];
  /** Candidate id such as "augment:tripleshot"; set by the pipeline. */
  id?: string;
  /** Every quoted claim with its source, re-checked by qa.ts. */
  facts?: StoryFact[];
}

interface Copy {
  htmlLang: string;
  prefix: string;
  kicker: string;
  hookAdded: string[];
  hookRemoved: string[];
  hookChanged: string[];
  hookSub: string;
  listAdded: [string, string];
  listRemoved: [string, string];
  listChanged: [string, string];
  note: string;
  siteKicker: string;
  site: string;
  end: string;
  disclaimer: string;
  rarity: Record<Rarity, string>;
  patchKicker: (version: string) => string;
  patchHook: (version: string) => string[];
  patchSub: string;
  patchSite: string;
  direction: Record<Direction, string>;
}

// Machine-written outside English; every non-English line needs a native read before posting.
const COPY: Record<Locale, Copy> = {
  en: {
    htmlLang: "en",
    prefix: "",
    kicker: "26.21 · PBE",
    hookAdded: ["New Mayhem", "augments are", "in the files"],
    hookRemoved: ["These Mayhem", "augments are", "gone from PBE"],
    hookChanged: ["Mayhem augments", "changing next", "patch"],
    hookSub: "Read from the PBE. Not final.",
    listAdded: ["New on PBE", "New"],
    listRemoved: ["Missing on PBE", "Gone"],
    listChanged: ["Reworded on PBE", "Changed"],
    note: "Subject to change before release.",
    siteKicker: "wasfun.lol",
    site: "Every PBE change, one page",
    end: "ARAM Mayhem patch data in 13 languages",
    disclaimer:
      "wasfun.lol isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.",
    rarity: { silver: "Silver", gold: "Gold", prismatic: "Prismatic" },
    patchKicker: (v) => `${v} · Patch day`,
    patchHook: (v) => [`Patch ${v}`, "is live"],
    patchSub: "Champion, item and augment changes.",
    patchSite: "Every change, one page",
    direction: { buff: "Buff", nerf: "Nerf", adjusted: "Adjusted" },
  },
  "zh-TW": {
    htmlLang: "zh-TW",
    prefix: "/zh-TW",
    kicker: "26.21 · PBE",
    hookAdded: ["大混戰新增幅", "已在 PBE", "檔案中現身"],
    hookRemoved: ["這些大混戰增幅", "從 PBE", "消失了"],
    hookChanged: ["大混戰增幅", "下個版本", "有調整"],
    hookSub: "資料取自 PBE，非最終版本",
    listAdded: ["PBE 新增", "新增"],
    listRemoved: ["PBE 已移除", "消失"],
    listChanged: ["PBE 內容調整", "調整"],
    note: "正式上線前可能再變動",
    siteKicker: "wasfun.lol",
    site: "所有 PBE 變動，一頁看完",
    end: "ARAM 大混戰版本資料，13 種語言",
    disclaimer:
      "wasfun.lol 未經 Riot Games 認可，亦不代表 Riot Games 或任何參與製作、管理 Riot Games 產品之人士的觀點或意見。",
    rarity: { silver: "白銀", gold: "黃金", prismatic: "稜彩" },
    patchKicker: (v) => `${v} · 版本更新`,
    patchHook: (v) => [`${v} 版本`, "正式上線"],
    patchSub: "英雄、裝備、增幅變動一覽",
    patchSite: "所有變動，一頁看完",
    direction: { buff: "增強", nerf: "削弱", adjusted: "調整" },
  },
  "zh-CN": {
    htmlLang: "zh-CN",
    prefix: "/zh-CN",
    kicker: "26.21 · PBE",
    hookAdded: ["海克斯大乱斗", "新强化符文", "已现身 PBE"],
    hookRemoved: ["这些乱斗强化", "从 PBE", "消失了"],
    hookChanged: ["乱斗强化符文", "下个版本", "有调整"],
    hookSub: "数据取自 PBE，非最终版本",
    listAdded: ["PBE 新增", "新增"],
    listRemoved: ["PBE 已移除", "消失"],
    listChanged: ["PBE 内容调整", "调整"],
    note: "正式上线前可能再变动",
    siteKicker: "wasfun.lol",
    site: "所有 PBE 变动，一页看完",
    end: "ARAM 乱斗版本数据，13 种语言",
    disclaimer:
      "wasfun.lol 未经 Riot Games 认可，也不代表 Riot Games 或任何参与制作、管理 Riot Games 产品人员的观点或意见。",
    rarity: { silver: "白银", gold: "黄金", prismatic: "棱彩" },
    patchKicker: (v) => `${v} · 版本更新`,
    patchHook: (v) => [`${v} 版本`, "正式上线"],
    patchSub: "英雄、装备、强化符文变动一览",
    patchSite: "所有变动，一页看完",
    direction: { buff: "加强", nerf: "削弱", adjusted: "调整" },
  },
  ja: {
    htmlLang: "ja",
    prefix: "/ja",
    kicker: "26.21 · PBE",
    hookAdded: ["メイヘムの", "新オーグメントが", "PBEに登場"],
    hookRemoved: ["PBEから消えた", "メイヘムの", "オーグメント"],
    hookChanged: ["メイヘムの", "オーグメント変更", "次のパッチ"],
    hookSub: "PBEデータより。確定ではありません",
    listAdded: ["PBEで追加", "新規"],
    listRemoved: ["PBEで削除", "消滅"],
    listChanged: ["PBEで変更", "変更"],
    note: "リリース前に変更される場合があります",
    siteKicker: "wasfun.lol",
    site: "PBEの変更を1ページで",
    end: "ARAMメイヘムのパッチ情報、13言語対応",
    disclaimer:
      "wasfun.lolはRiot Gamesの公式なものではなく、Riot Gamesまたは Riot Gamesの製品の制作・管理に公式に関わる者の見解や意見を反映するものではありません。",
    rarity: { silver: "シルバー", gold: "ゴールド", prismatic: "プリズマ" },
    patchKicker: (v) => `${v} · パッチ`,
    patchHook: (v) => [`パッチ${v}`, "実装"],
    patchSub: "チャンピオン・アイテム・オーグメントの変更",
    patchSite: "すべての変更を1ページで",
    direction: { buff: "強化", nerf: "弱体化", adjusted: "調整" },
  },
  ko: {
    htmlLang: "ko",
    prefix: "/ko",
    kicker: "26.21 · PBE",
    hookAdded: ["아수라장 신규", "증강이 PBE에", "이미 등장"],
    hookRemoved: ["PBE에서", "사라진", "아수라장 증강"],
    hookChanged: ["아수라장 증강", "다음 패치", "변경점"],
    hookSub: "PBE 데이터 기준, 확정 아님",
    listAdded: ["PBE 신규", "신규"],
    listRemoved: ["PBE 삭제", "삭제"],
    listChanged: ["PBE 변경", "변경"],
    note: "출시 전에 바뀔 수 있습니다",
    siteKicker: "wasfun.lol",
    site: "PBE 변경점을 한 페이지에",
    end: "ARAM 아수라장 패치 데이터, 13개 언어",
    disclaimer:
      "wasfun.lol은 Riot Games의 공식 승인을 받지 않았으며 Riot Games 또는 Riot Games 제품의 제작·관리에 공식적으로 관여한 사람들의 견해나 의견을 반영하지 않습니다.",
    rarity: { silver: "실버", gold: "골드", prismatic: "프리즘" },
    patchKicker: (v) => `${v} · 패치`,
    patchHook: (v) => [`패치 ${v}`, "적용"],
    patchSub: "챔피언·아이템·증강 변경점",
    patchSite: "모든 변경점을 한 페이지에",
    direction: { buff: "버프", nerf: "너프", adjusted: "조정" },
  },
};

/** The shared closing card: site, tagline and the Riot disclaimer. */
export function endSceneFor(locale: Locale): Scene {
  return endScene(COPY[locale], locale);
}

/** URL path prefix of a locale's site pages ("" for English). */
export function localePrefix(locale: Locale): string {
  return COPY[locale].prefix;
}

export function htmlLangFor(locale: Locale): string {
  return COPY[locale].htmlLang;
}

const ROW_CAP = { added: 4, removed: 4, changed: 3, champions: 4, augments: 3, items: 3 } as const;
const isCjk = (locale: Locale) => locale !== "en";

function endScene(c: Copy, locale: Locale): Scene {
  return {
    type: "end",
    dur: 3,
    kicker: c.siteKicker,
    line: c.end,
    cta: "wasfun.lol",
    disclaimer: c.disclaimer,
    size: isCjk(locale) ? 44 : 64,
  };
}

// ----------------------------------------------------------------- PBE preview

export interface PbePreviewLike {
  events: {
    entity_type: string;
    canonical_id: string;
    slug: string;
    names: Record<string, string>;
    change_kind: string;
    fields_changed: string[];
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  }[];
}

/** Null when the preview holds no augment event, so there is nothing to show. */
export function buildPbePreviewStoryboard(data: PbePreviewLike, locale: Locale): Storyboard | null {
  const c = COPY[locale];
  const augments = data.events.filter((event) => event.entity_type === "augment");
  if (!augments.length) return null;

  const byKind = { added: [] as typeof augments, removed: [] as typeof augments, changed: [] as typeof augments };
  for (const event of augments) {
    byKind[event.change_kind === "added" ? "added" : event.change_kind === "removed" ? "removed" : "changed"].push(event);
  }

  const item = (event: (typeof augments)[number], tagKind: TagKind, tag: string): ListItem => {
    const rarity = (event.after?.rarity ?? event.before?.rarity ?? null) as Rarity | null;
    return {
      name: event.names[locale] ?? event.names.en ?? event.slug,
      rarity,
      sub: rarity ? (c.rarity[rarity] ?? rarity) : "",
      tag,
      tagKind,
    };
  };

  // More new augments than fit on screen: lead with the rarest, then by name.
  const rarityRank = (event: (typeof augments)[number]) => {
    const rarity = (event.after?.rarity ?? null) as Rarity | null;
    return rarity ? ["prismatic", "gold", "silver"].indexOf(rarity) : 3;
  };
  byKind.added.sort(
    (x, y) => rarityRank(x) - rarityRank(y) || (x.names.en ?? x.slug).localeCompare(y.names.en ?? y.slug),
  );

  const hook = byKind.added.length ? c.hookAdded : byKind.removed.length ? c.hookRemoved : c.hookChanged;
  const scenes: Scene[] = [
    { type: "title", dur: 2.6, kicker: c.kicker, lines: hook, sub: c.hookSub, size: isCjk(locale) ? 56 : 76 },
  ];
  // Rows stay readable on a phone at four or fewer. No counts are printed.
  if (byKind.added.length) {
    scenes.push({
      type: "list", dur: 4.6, kicker: c.kicker, title: c.listAdded[0], note: c.note,
      items: byKind.added.slice(0, ROW_CAP.added).map((e) => item(e, "new", c.listAdded[1])),
    });
  }
  if (byKind.removed.length) {
    scenes.push({
      type: "list", dur: 4.2, kicker: c.kicker, title: c.listRemoved[0], note: c.note,
      items: byKind.removed.slice(0, ROW_CAP.removed).map((e) => item(e, "gone", c.listRemoved[1])),
    });
  }
  if (byKind.changed.length) {
    scenes.push({
      type: "list", dur: 3.6, kicker: c.kicker, title: c.listChanged[0], note: c.note,
      items: byKind.changed.slice(0, ROW_CAP.changed).map((e) => item(e, "changed", c.listChanged[1])),
    });
  }
  // The real PBE card with its count strip hidden, so no number is shown.
  scenes.push({
    type: "site", dur: 5, path: `${c.prefix}/patch-notes`, from: "#pbe-title", offset: 70, scroll: 300,
    hide: ["#pbe .bc-stats"], captionKicker: c.siteKicker, caption: c.site,
  });
  scenes.push(endScene(c, locale));
  return { locale, htmlLang: c.htmlLang, fps: 30, shellPath: `${c.prefix}/patch-notes`, scenes };
}

// -------------------------------------------------------------- metric formatting

const FIELD_ALIASES: Record<string, string> = {
  movespeed: "moveSpeed",
  cost_coefficients: "cost",
  cooldown_coefficients: "cooldown",
  effect_amounts: "effect",
  coefficients: "ratio",
};
/** Fields whose values are prose or tags, not numbers. */
const TEXT_FIELDS = new Set(["tooltip", "description", "categories", "name", "rarity", "stats", "passive", "active"]);
/** Between two neighbouring ranks a value jumping more than this is data noise, not a balance change. */
const GLITCH_RATIO = 4;

function fmt(value: number): string {
  return String(Number(value.toFixed(3)));
}

function toNumbers(raw: unknown): number[] | null {
  const parse = (part: unknown): number | null => {
    const text = String(part).trim();
    return /^-?\d+(?:\.\d+)?(?:e-?\d+)?$/i.test(text) ? Number(text) : null;
  };
  if (Array.isArray(raw)) {
    const nums = raw.map(parse);
    return nums.length && nums.every((n) => n !== null) ? (nums as number[]) : null;
  }
  if (typeof raw === "number") return [raw];
  if (typeof raw !== "string") return null;
  const list = /^\s*\[([^[\]]*)\]\s*$/.exec(raw);
  if (list) {
    const nums = list[1].split(",").map(parse);
    return nums.length && nums.every((n) => n !== null) ? (nums as number[]) : null;
  }
  const single = parse(raw);
  return single === null ? null : [single];
}

function hasGlitch(values: number[]): boolean {
  for (let i = 1; i < values.length; i++) {
    const [a, b] = [values[i - 1], values[i]];
    if (a !== 0 && b !== 0 && (Math.abs(b / a) > GLITCH_RATIO || Math.abs(a / b) > GLITCH_RATIO)) return true;
  }
  return false;
}

function compact(values: number[]): string {
  const text = values.map(fmt);
  return text.every((v) => v === text[0]) ? text[0] : `${text[0]}–${text[text.length - 1]}`;
}

/**
 * One metric as a label plus "before → after" the way a player reads it, or null
 * when it is prose, unnamed, unchanged, mismatched in length or looks like data noise.
 * Lists show their first and last rank ("24–14 → 24–16").
 */
export function formatMetricChange(
  label: string,
  before: unknown,
  after: unknown,
  fields: Record<string, string>,
): { sub: string; value: string } | null {
  const parts = label.split(".");
  let slot: string | null = null;
  let key: string | undefined;
  if (parts[0] === "abilities" && /^[QWER]$/.test(parts[1] ?? "")) {
    slot = parts[1];
    key = parts[2];
  } else if (parts[0] === "base_stats") {
    key = parts[1];
  } else {
    key = parts[0];
  }
  if (!key) return null;
  const field = FIELD_ALIASES[key] ?? key;
  if (TEXT_FIELDS.has(field) || !fields[field]) return null;

  const b = toNumbers(before);
  const a = toNumbers(after);
  if (!b || !a || b.length !== a.length) return null;
  if (hasGlitch(b) || hasGlitch(a)) return null;
  const from = compact(b);
  const to = compact(a);
  if (from === to) return null;
  return { sub: slot ? `${slot} · ${fields[field]}` : fields[field], value: `${from} → ${to}` };
}

/** Buff or nerf for one numeric metric, or null when it is not a clean numeric change. */
export function metricDirection(label: string, before: unknown, after: unknown): Direction | null {
  const b = toNumbers(before);
  const a = toNumbers(after);
  if (!b || !a || b.length !== a.length || hasGlitch(b) || hasGlitch(a)) return null;
  return classifyDirection(label, b, a);
}

/** First number that changed in two same-length English descriptions: "20 Ability Haste" -> "10". */
function describeItemChange(before: string, after: string): { value: string; sub: string; from: number; to: number } | null {
  const a = before.split(/\s+/);
  const b = after.split(/\s+/);
  if (a.length !== b.length) return null;
  const numeric = /^\d+(?:\.\d+)?%?$/;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && numeric.test(a[i]) && numeric.test(b[i])) {
      const words: string[] = [];
      for (let j = i + 1; j < a.length && words.length < 2 && !numeric.test(a[j]) && /^[A-Za-z']+$/.test(a[j]); j++) {
        words.push(a[j]);
      }
      return { value: `${a[i]} → ${b[i]}`, sub: words.join(" "), from: parseFloat(a[i]), to: parseFloat(b[i]) };
    }
  }
  return null;
}

// -------------------------------------------------------------------- patch day

export interface PatchLabels {
  /** messages `patchNotes.fields`, `.sections` and `.kinds` for the locale. */
  fields: Record<string, string>;
  sections: Record<string, string>;
  kinds: Record<string, string>;
}

export interface NamedRow {
  slug: string;
  name: string;
  id?: string | number;
  augmentId?: string | number;
  icon?: string;
  [localizedName: string]: unknown;
}

interface PatchChangeLike {
  kind: string;
  subject: Record<string, string | undefined>;
  targets?: { type: string; slug: string; name: string; known?: boolean; names?: Record<string, string>; href?: string }[];
  metrics?: { label: string; before: unknown; after: unknown }[];
}

export interface PatchNoteLike {
  version: string;
  sections: { id: string; changes: PatchChangeLike[] }[];
}

const NAME_KEY: Record<Locale, string | null> = {
  en: null,
  "zh-TW": "name_zh_TW",
  "zh-CN": "name_zh_CN",
  ja: "name_ja",
  ko: "name_ko",
};

function localName(row: NamedRow | undefined, fallback: string, locale: Locale): string {
  const key = NAME_KEY[locale];
  const localized = key && row ? row[key] : null;
  return typeof localized === "string" && localized ? localized : (row?.name ?? fallback);
}

export interface PatchDayInput {
  patch: PatchNoteLike;
  catalogs: { champions: NamedRow[]; augments: NamedRow[]; items: NamedRow[] };
  labels: PatchLabels;
  locale: Locale;
}

/** Null when no change in the patch is clean enough to put on screen. */
export function buildPatchDayStoryboard({ patch, catalogs, labels, locale }: PatchDayInput): Storyboard | null {
  const c = COPY[locale];
  const bySlug = (rows: NamedRow[]) => new Map(rows.map((row) => [row.slug, row]));
  const champions = bySlug(catalogs.champions);
  const augments = bySlug(catalogs.augments);
  const section = (id: string) => patch.sections.find((s) => s.id === id)?.changes ?? [];

  // Champions: rows with the most clean changes first; show each one's lead change.
  const championRows = section("champions")
    .flatMap((change) => {
      const target = change.targets?.[0];
      if (!target || target.known === false) return [];
      const metrics = (change.metrics ?? [])
        .map((m) => formatMetricChange(m.label, m.before, m.after, labels.fields))
        .filter((m): m is { sub: string; value: string } => m !== null);
      if (!metrics.length) return [];
      const row = champions.get(target.slug);
      const name = localName(row, target.name, locale);
      const lead = (change.metrics ?? []).find((m) => formatMetricChange(m.label, m.before, m.after, labels.fields) !== null);
      const direction = lead ? metricDirection(lead.label, lead.before, lead.after) : null;
      const item: ListItem = {
        name,
        sub: metrics[0].sub,
        value: metrics[0].value,
        art: { kind: "champ", id: target.slug, url: row?.icon ?? null, alt: target.name },
        ...(direction ? { direction, directionLabel: c.direction[direction] } : {}),
      };
      return [{ count: metrics.length, item }];
    })
    .sort((x, y) => y.count - x.count || x.item.name.localeCompare(y.item.name))
    .slice(0, ROW_CAP.champions)
    .map((row) => row.item);

  const augmentRows = section("augments")
    .flatMap((change): ListItem[] => {
      const target = change.targets?.[0];
      if (!target || target.known === false) return [];
      // A "name" change is the scraper picking up a second stringtable key, not a rework.
      const metrics = (change.metrics ?? []).filter((m) => m.label !== "name");
      if (!metrics.length) return [];
      // "Juiced: effect text changed" tells a viewer nothing. A reworded augment is a wording-diff clip
      // (reword.ts); here only an augment that arrived or left is news without its text.
      if (change.kind !== "added" && change.kind !== "removed") return [];
      const kind = change.kind === "added" ? "new" : "gone";
      const row = augments.get(target.slug);
      return [{
        name: localName(row, target.name, locale),
        art: { kind: "aug", id: row?.augmentId === undefined ? target.slug : String(row.augmentId), url: row?.icon ?? null, alt: target.name },
        sub: labels.fields[metrics[0].label] ?? "",
        tag: labels.kinds[change.kind] ?? labels.kinds.changed,
        tagKind: kind,
      }];
    })
    .slice(0, ROW_CAP.augments);

  const itemRows = section("new_items")
    .flatMap((change): ListItem[] => {
      const target = change.targets?.[0];
      if (!target || target.known === false) return [];
      const itemId = /\/items\/(\d+)$/.exec(target.href ?? "")?.[1] ?? null;
      // Only Mayhem items (base items and their ARAM variants) are news here: the 77xxxx jade set, Arena
      // (44xxxx) and other modes' copies carry old art and stats. The site decides this in one place.
      if (itemId && !isMayhemItemId(Number(itemId))) return [];
      const description = (change.metrics ?? []).find((m) => m.label === "description");
      const detail = description ? describeItemChange(String(description.before), String(description.after)) : null;
      if (!detail) return [];
      const catalogRow = itemId ? catalogs.items.find((row) => String(row.id) === itemId) : undefined;
      const direction = classifyDirection(detail.sub, [detail.from], [detail.to]);
      // Item text is English only in the data, so the stat name is shown only in English.
      return [{
        name: target.name,
        value: detail.value,
        ...(locale === "en" && detail.sub ? { sub: detail.sub } : {}),
        ...(itemId ? { art: { kind: "item" as const, id: itemId, url: catalogRow?.icon ?? null, alt: target.name } } : {}),
        ...(direction !== "adjusted" ? { direction, directionLabel: c.direction[direction] } : {}),
      }];
    })
    // The same item can be changed once per game mode; the clip lists it once.
    .filter((row, i, all) => all.findIndex((other) => other.name === row.name) === i)
    .slice(0, ROW_CAP.items);

  if (!championRows.length && !augmentRows.length && !itemRows.length) return null;

  const kicker = c.patchKicker(patch.version);
  const scenes: Scene[] = [
    { type: "title", dur: 2.6, kicker, lines: c.patchHook(patch.version), sub: c.patchSub, size: isCjk(locale) ? 56 : 76 },
  ];
  if (championRows.length) {
    scenes.push({ type: "list", dur: 4.8, kicker, title: labels.sections.champions, items: championRows });
  }
  if (augmentRows.length) {
    scenes.push({ type: "list", dur: 3.6, kicker, title: labels.sections.augments, items: augmentRows });
  }
  if (itemRows.length) {
    scenes.push({ type: "list", dur: 4, kicker, title: labels.sections.new_items, items: itemRows });
  }
  // The site, scrolled to the first section the clip listed. Its champion frames are coloured by tier,
  // which the clip never says, so that colour is switched off.
  const firstSection = championRows.length ? "champions" : augmentRows.length ? "augments" : "new-items";
  scenes.push({
    type: "site", dur: 4.6, path: `${c.prefix}/patch-notes`, from: `section[id$="-${firstSection}"]`, offset: 84, scroll: 420,
    css: PLAIN_FRAMES_CSS, captionKicker: c.siteKicker, caption: c.patchSite,
  });
  scenes.push(endScene(c, locale));
  return { locale, htmlLang: c.htmlLang, fps: 30, shellPath: `${c.prefix}/patch-notes`, scenes };
}

/** The site's grade-coloured champion and item frames (`.ent`) drawn as its plain, ungraded edge. */
const PLAIN_FRAMES_CSS =
  ".ent{box-shadow:none !important}.ent>.ring{background:#3d3750 !important;animation:none !important}.ent>.sheen{display:none !important}";
