/**
 * Gate between a rendered clip and Jason's review. Pure checks, run by the CLI:
 *
 *   lintCopy        our own words follow the owner's rules (no statistics, tiers or
 *                   advice, no new-augment counts, no endorsement or price claims)
 *   verifyFacts     every quoted claim still matches the data file it came from
 *   checkShape      length range and the closing disclaimer
 *   checkRenderReport  what the renderer measured: overflow, safe zone, art that loaded
 *
 * Quoted game text (augment descriptions, names, numbers) is data, not our copy, so
 * the copy lint skips it; verifyFacts is what keeps it honest.
 */

import type { Scene, Storyboard } from "./storyboards";

export interface Finding {
  severity: "error" | "warn";
  check: string;
  message: string;
  scene?: number;
}

export function summarize(findings: Finding[]): { ok: boolean; errors: number; warnings: number } {
  const errors = findings.filter((f) => f.severity === "error").length;
  return { ok: errors === 0, errors, warnings: findings.length - errors };
}

// ------------------------------------------------------------------ copy lint

export interface Authored {
  scene: number;
  text: string;
}

/** Our own words in a storyboard: kickers, titles, labels, captions. Not quoted data, not the disclaimer. */
export function authoredStrings(sb: Storyboard): Authored[] {
  const out: Authored[] = [];
  sb.scenes.forEach((scene: Scene, i) => {
    const add = (...texts: (string | undefined)[]) => {
      for (const text of texts) if (text) out.push({ scene: i, text });
    };
    switch (scene.type) {
      case "title":
        add(scene.kicker, ...scene.lines, scene.sub);
        break;
      case "hero":
        add(scene.kicker, ...scene.lines, ...(scene.chips ?? []).map((c) => c.text));
        break;
      case "explain":
        add(scene.kicker, scene.label, scene.note, ...scene.chips.map((c) => c.text));
        break;
      case "stage":
        add(scene.kicker, ...scene.chips.map((c) => c.text));
        break;
      case "diff":
        add(scene.kicker, scene.beforeLabel, scene.afterLabel, scene.note, ...scene.chips.map((c) => c.text));
        break;
      case "list":
        add(scene.kicker, scene.title, scene.note, ...scene.items.flatMap((item) => [item.tag, item.sub]));
        break;
      case "hook":
        add(scene.kicker, ...scene.lines.map((words) => words.join(" ")), scene.sub);
        break;
      case "band":
        // the name and the rule are quoted data (verifyFacts); the counter is a number
        add(scene.kicker, scene.label);
        break;
      case "bands":
        add(scene.kicker, scene.title);
        break;
      case "site":
        add(scene.captionKicker, scene.caption);
        break;
      case "end":
        add(scene.kicker, scene.line, scene.cta, scene.prompt);
        break;
    }
  });
  return out;
}

const BANNED: { pattern: RegExp; why: string }[] = [
  { pattern: /win\s?rates?|pick\s?rates?|ban\s?rates?|\btiers?\b|tier\s?list/i, why: "statistic or tier" },
  { pattern: /\b(?:best|worst|broken|op|must|should|recommend(?:ed)?|meta)\b/i, why: "advice or judgement" },
  { pattern: /\b(?:take|pick|grab|buy)\s+(?:this|it|that)\b/i, why: "pick advice" },
  { pattern: /勝率|胜率|選取率|选取率|選用率|选用率|登場率|出場率|梯隊|梯队|最強|最强|最佳|必選|必选|必拿|推薦|推荐|強勢|强势/, why: "statistic, tier or advice (zh)" },
  { pattern: /승률|픽률|밴률|티어|추천|최강|최고의/, why: "statistic, tier or advice (ko)" },
  { pattern: /ピック率|勝率|ティア|おすすめ|オススメ|最強|必須/, why: "statistic, tier or advice (ja)" },
  { pattern: /\b\d+\s*(?:new|added)\b|\b(?:new|added)\s+(?:augments?|items?|champions?)\s*[:(]?\s*\d+/i, why: "count of new things (sources disagree before release)" },
  { pattern: /(?:新增|新)\s*\d+|\d+\s*(?:個|个|つ|개)\s*(?:新|の新|신규)/, why: "count of new things" },
  { pattern: /\b(?:official(?:ly)?|approved|endorsed|partner(?:ed|ship)?|sponsored)\b/i, why: "implies Riot's approval" },
  { pattern: /[$€£¥]\s?\d|\bfree\b|\bpremium\b|\bvip\b|membership|subscribe|\bdiscount\b|\bsale\b|免費|免费|會員|会员|無料|무료/i, why: "price or promotion" },
];

/** The banned-copy rules applied to any of our own strings (captions and descriptions use this too). */
export function lintTexts(texts: Authored[]): Finding[] {
  const findings: Finding[] = [];
  for (const { scene, text } of texts) {
    for (const { pattern, why } of BANNED) {
      if (pattern.test(text)) {
        findings.push({ severity: "error", check: "copy", scene, message: `"${text}" (${why})` });
      }
    }
  }
  return findings;
}

export function lintCopy(sb: Storyboard): Finding[] {
  return lintTexts(authoredStrings(sb));
}

// --------------------------------------------------------------------- facts

/** Re-reads each quoted claim's source and fails when the data no longer says exactly that. */
export function verifyFacts(sb: Storyboard, read: (file: string) => unknown): Finding[] {
  const quotes = sb.scenes.some((scene) => scene.type === "explain" || scene.type === "stage" || scene.type === "diff" || scene.type === "band" || scene.type === "bands");
  if (!sb.facts?.length) {
    return quotes
      ? [{ severity: "error", check: "facts", message: "storyboard quotes game text but has no source facts: nothing on screen can be traced to data" }]
      : [];
  }
  const findings: Finding[] = [];
  for (const fact of sb.facts) {
    const { file, key, field } = fact.source;
    let data: unknown;
    try {
      data = read(file);
    } catch (error) {
      findings.push({ severity: "error", check: "facts", message: `cannot read ${file}: ${(error as Error).message}` });
      continue;
    }
    const rows = Array.isArray(data)
      ? data
      : Object.values((data ?? {}) as Record<string, unknown>).find((v) => Array.isArray(v)) ?? [];
    const row = (rows as Record<string, unknown>[]).find((r) => r.slug === key || r.id === key || r.canonical_id === key);
    if (!row) {
      findings.push({ severity: "error", check: "facts", message: `${file}: no row "${key}" (removed since planning?)` });
      continue;
    }
    const found = field.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), row);
    const current = typeof found === "string" ? found.trim() : null;
    if (current !== fact.value.trim()) {
      findings.push({
        severity: "error",
        check: "facts",
        message: `${file} ${key}.${field} no longer matches the clip (data changed after planning; re-plan)`,
      });
    }
  }
  return findings;
}

// --------------------------------------------------------------------- shape

export const MIN_SECONDS = 10;
export const MAX_SECONDS = 30;

export function checkShape(sb: Storyboard): Finding[] {
  const findings: Finding[] = [];
  const seconds = sb.scenes.reduce((sum, s) => sum + s.dur, 0);
  if (seconds < MIN_SECONDS || seconds > MAX_SECONDS) {
    findings.push({
      severity: "error",
      check: "shape",
      message: `${seconds.toFixed(1)} s is outside ${MIN_SECONDS}-${MAX_SECONDS} s`,
    });
  }
  // A reading scene with no counted figure is words appearing and then a still frame: the art never moves.
  for (const [i, scene] of sb.scenes.entries()) {
    if (scene.type === "stage" && !scene.lines.some((line) => line.runs.some((run) => run.count))) {
      findings.push({
        severity: "warn",
        check: "motion",
        scene: i,
        message: "no figure counts up in the reading scene: once the words are read, nothing moves. Check it looks worth posting.",
      });
    }
  }
  const last = sb.scenes[sb.scenes.length - 1];
  if (!last || last.type !== "end" || !last.disclaimer) {
    findings.push({ severity: "error", check: "shape", message: "the clip must close on the card with the Riot disclaimer" });
  }
  return findings;
}

/** The clip still matches what the data says today: re-planning the same candidate gives the same scenes. */
export function checkFresh(stored: Storyboard, rebuilt: Storyboard | null): Finding[] {
  if (!rebuilt) {
    return [{ severity: "error", check: "fresh", message: "the data no longer supports this clip (candidate is blocked now); re-plan or drop it" }];
  }
  return JSON.stringify(stored.scenes) === JSON.stringify(rebuilt.scenes)
    ? []
    : [{ severity: "error", check: "fresh", message: "the data changed since planning: re-plan and re-render" }];
}

// ------------------------------------------------------------------- render

export interface RenderReport {
  storyboard: string;
  seconds: number;
  fps: number;
  fixtureArt: boolean;
  /** Mean per-channel difference (0-255) between a looping clip's first and last frame; null or absent when the clip does not loop. */
  loopDiff?: number | null;
  scenes: {
    scene: number;
    type: string;
    overflow: string[];
    outOfSafeZone: string[];
    art: { id: string; via: string; ok: boolean }[];
  }[];
}

/** A loop whose last frame differs from its first by more than this jumps visibly when the platform replays it. */
export const MAX_LOOP_DIFF = 5;

export function checkRenderReport(report: RenderReport, options: { allowFixtureArt?: boolean } = {}): Finding[] {
  const findings: Finding[] = [];
  if (typeof report.loopDiff === "number" && report.loopDiff > MAX_LOOP_DIFF) {
    findings.push({
      severity: "warn",
      check: "loop",
      message: `the last frame differs from the first by ${report.loopDiff.toFixed(1)} (limit ${MAX_LOOP_DIFF}): the clip will jump when it loops`,
    });
  }
  if (report.fixtureArt && !options.allowFixtureArt) {
    findings.push({ severity: "error", check: "fixture-art", message: "rendered with placeholder art: a layout preview, never to be posted" });
  }
  for (const scene of report.scenes) {
    for (const text of scene.overflow) {
      findings.push({ severity: "error", check: "overflow", scene: scene.scene, message: `text does not fit: ${text}` });
    }
    for (const box of scene.outOfSafeZone) {
      findings.push({ severity: "error", check: "safe-zone", scene: scene.scene, message: `outside the area platform buttons leave free: ${box}` });
    }
    for (const art of scene.art) {
      if (!art.ok) findings.push({ severity: "error", check: "art", scene: scene.scene, message: `art did not load (${art.via}): ${art.id}` });
    }
  }
  return findings;
}
