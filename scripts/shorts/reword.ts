/**
 * "Reworded on PBE" clips: the exact wording of an augment or item before and after,
 * with the words that changed marked. Source: public/data/pbe-preview.json text events.
 *
 * Only a change a player could notice becomes a clip. The text is cleaned first
 * (markup dropped, @value@ tokens shown as X, flavour text ignored), and when nothing
 * but spacing, renamed variables or flavour moved, the candidate is blocked with that
 * reason. Values the files do not hold yet stay X: nothing is guessed.
 */

import {
  MAX_SHORT_CHARS,
  contextOps,
  diffWords,
  maskTokens,
  visualLength,
  type Assessment,
  type Candidate,
  type DiffOp,
  type FactSource,
} from "./facts";
import { endSceneFor, htmlLangFor, type ArtRef, type Chip, type Locale, type Rarity, type Scene, type Storyboard } from "./storyboards";

export interface RewordEventLike {
  entity_type: string;
  canonical_id: string;
  slug: string;
  names: Record<string, string>;
  change_kind: string;
  fields_changed: string[];
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

export interface RewordCatalogs {
  augments: { slug: string; name: string; rarity?: string; augmentId?: string | number; icon?: string }[];
  items: { id: string | number; name: string; icon?: string }[];
}

export interface RewordLabels {
  rarity: Record<string, string>;
  augment: string;
  item: string;
}

export interface RewordFacts {
  kind: "reword";
  slug: string;
  entityType: "augment" | "item";
  displayName: string;
  rarity: Rarity | null;
  art: ArtRef | null;
  ops: DiffOp[];
  /** Raw before/after text as stored, for the source check. */
  texts: { before: string; after: string };
  sources: FactSource[];
  /** True when @value@ tokens were shown as X. */
  maskedValues: boolean;
}

const FILE = "public/data/pbe-preview.json";
const CONTEXT_WORDS = 6;
const TEXT_FIELD: Record<string, string> = { augment: "tooltip", item: "description" };

const RARITIES = new Set(["silver", "gold", "prismatic"]);

/** What a player reads: lore dropped, markup and tokens cleaned. */
const readable = (raw: string) => maskTokens(raw.replace(/<flavorText>[\s\S]*?<\/flavorText>/gi, " "));

const widthOf = (ops: DiffOp[], drop: DiffOp["type"]) =>
  visualLength(ops.filter((op) => op.type !== drop).map((op) => op.text).join(" "));

export function assessReword(event: RewordEventLike, locale: Locale, catalogs: RewordCatalogs): Assessment<RewordFacts> {
  const entityType = event.entity_type;
  const field = TEXT_FIELD[entityType];
  if (event.change_kind !== "text") return { ok: false, reasons: [`not a text change (${event.change_kind})`] };
  if (!field) return { ok: false, reasons: [`no text field for ${entityType}`] };
  const before = event.before?.[field];
  const after = event.after?.[field];
  if (typeof before !== "string" || typeof after !== "string") {
    return { ok: false, reasons: [`missing before/after ${field}`] };
  }

  const ops = diffWords(readable(before), readable(after));
  if (!ops.some((op) => op.type !== "same")) {
    return { ok: false, reasons: ["no visible wording change (only spacing, renamed variables or flavour text)"] };
  }
  const shown = contextOps(ops, CONTEXT_WORDS);
  const reasons: string[] = [];
  if (widthOf(shown, "add") > MAX_SHORT_CHARS) reasons.push(`before text too long for a short (${widthOf(shown, "add")} width units)`);
  if (widthOf(shown, "del") > MAX_SHORT_CHARS) reasons.push(`after text too long for a short (${widthOf(shown, "del")} width units)`);
  if (reasons.length) return { ok: false, reasons };

  const displayName = event.names[locale] ?? event.names.en ?? event.slug;
  let art: ArtRef | null = null;
  let rarity: Rarity | null = null;
  if (entityType === "augment") {
    const row = catalogs.augments.find((a) => a.slug === event.slug);
    const r = row?.rarity ?? (event.after?.rarity as string | undefined) ?? (event.before?.rarity as string | undefined);
    rarity = r && RARITIES.has(r) ? (r as Rarity) : null;
    art = row ? { kind: "aug", id: row.augmentId === undefined ? row.slug : String(row.augmentId), url: row.icon ?? null, alt: event.names.en ?? row.name } : null;
  } else if (entityType === "item") {
    const row = catalogs.items.find((i) => String(i.id) === event.canonical_id) ?? catalogs.items.find((i) => i.name === event.names.en);
    art = row ? { kind: "item", id: String(row.id), url: row.icon ?? null, alt: event.names.en ?? row.name } : null;
  }

  const changed = ops.filter((op) => op.type !== "same").reduce((n, op) => n + op.text.split(/\s+/).length, 0);
  return {
    ok: true,
    score: Math.min(changed, 20) * 2 + (art ? 5 : 0),
    notes: art ? [] : ["no art found for this entity"],
    facts: {
      kind: "reword",
      slug: event.slug,
      entityType: entityType as "augment" | "item",
      displayName,
      rarity,
      art,
      ops: shown,
      texts: { before, after },
      sources: [
        { file: FILE, key: event.canonical_id, field: `before.${field}` },
        { file: FILE, key: event.canonical_id, field: `after.${field}` },
      ],
      maskedValues: /@[^@\s][^@]*@/.test(before + after),
    },
  };
}

/** Every text event on the PBE as a candidate: ready ones by score, blocked ones with their reasons. */
export function rankRewords(events: RewordEventLike[], locale: Locale, catalogs: RewordCatalogs): Candidate[] {
  const candidates = events
    .filter((event) => event.change_kind === "text" && TEXT_FIELD[event.entity_type])
    .map((event): Candidate => {
      const id = `reword:${event.entity_type}:${event.slug}`;
      const label = event.names[locale] ?? event.names.en ?? event.slug;
      const result = assessReword(event, locale, catalogs);
      return result.ok
        ? { id, format: "reword", label, ready: true, score: result.score, reasons: [], notes: result.notes }
        : { id, format: "reword", label, ready: false, score: 0, reasons: result.reasons, notes: [] };
    });
  return candidates.sort((x, y) => Number(y.ready) - Number(x.ready) || y.score - x.score || x.id.localeCompare(y.id));
}

// ------------------------------------------------------------------ storyboard

interface Copy {
  kicker: (entity: string) => string;
  hook: (name: string) => string[];
  before: string;
  after: string;
  notFinal: string;
  masked: string;
}

// Machine-written outside English; every non-English line needs a native read before posting.
const COPY: Record<Locale, Copy> = {
  en: {
    kicker: (e) => `PBE · ${e}`,
    hook: (n) => ["Reworded", n, "on PBE"],
    before: "Before",
    after: "After",
    notFinal: "Read from the PBE, not final.",
    masked: "X is a value the files do not show yet.",
  },
  "zh-TW": {
    kicker: (e) => `PBE · ${e}`,
    hook: (n) => [n, "PBE 上改了文字"],
    before: "調整前",
    after: "調整後",
    notFinal: "資料取自 PBE，非最終版本。",
    masked: "X 代表檔案中尚未公布的數值。",
  },
  "zh-CN": {
    kicker: (e) => `PBE · ${e}`,
    hook: (n) => [n, "PBE 上改了文字"],
    before: "调整前",
    after: "调整后",
    notFinal: "数据取自 PBE，非最终版本。",
    masked: "X 代表文件中尚未公布的数值。",
  },
  ja: {
    kicker: (e) => `PBE · ${e}`,
    hook: (n) => [n, "PBEで文言変更"],
    before: "変更前",
    after: "変更後",
    notFinal: "PBEデータより。確定ではありません。",
    masked: "Xは未公開の数値です。",
  },
  ko: {
    kicker: (e) => `PBE · ${e}`,
    hook: (n) => [n, "PBE 문구 변경"],
    before: "변경 전",
    after: "변경 후",
    notFinal: "PBE 데이터 기준, 확정 아님.",
    masked: "X는 아직 공개되지 않은 수치입니다.",
  },
};

const READ_UNITS_PER_SECOND = 24;
const readSeconds = (width: number) => 0.9 + width / READ_UNITS_PER_SECOND;

export function buildRewordStoryboard(facts: RewordFacts, locale: Locale, labels: RewordLabels): Storyboard {
  const c = COPY[locale];
  const entity = facts.entityType === "augment" ? labels.augment : labels.item;
  const chips: Chip[] = [];
  if (facts.rarity) chips.push({ text: labels.rarity[facts.rarity] ?? facts.rarity, tone: facts.rarity });

  const hook = c.hook(facts.displayName);
  const before = facts.ops.filter((op) => op.type !== "add");
  const after = facts.ops.filter((op) => op.type !== "del");
  const beforeWidth = widthOf(facts.ops, "add");
  const afterWidth = widthOf(facts.ops, "del");
  const afterAt = Number(Math.max(2.4, 0.4 + readSeconds(beforeWidth) * 0.8).toFixed(2));
  const dur = Number((afterAt + readSeconds(afterWidth) + 2.2).toFixed(1));

  const scenes: Scene[] = [
    {
      type: "hero",
      dur: 2.4,
      kicker: c.kicker(entity),
      art: facts.art,
      rarity: facts.rarity,
      lines: hook,
      accent: hook.indexOf(facts.displayName),
      chips: chips.slice(0, 1),
      size: locale === "en" ? 72 : 56,
    },
    {
      type: "diff",
      dur,
      kicker: c.kicker(entity),
      art: facts.art,
      rarity: facts.rarity,
      name: facts.displayName,
      chips,
      beforeLabel: c.before,
      afterLabel: c.after,
      before,
      after,
      afterAt,
      note: facts.maskedValues ? `${c.notFinal} ${c.masked}` : c.notFinal,
    },
    endSceneFor(locale),
  ];

  return {
    id: `reword:${facts.entityType}:${facts.slug}`,
    locale,
    htmlLang: htmlLangFor(locale),
    fps: 30,
    scenes,
    facts: [
      { source: facts.sources[0], value: facts.texts.before },
      { source: facts.sources[1], value: facts.texts.after },
    ],
  };
}
