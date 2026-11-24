/**
 * Key-point drift (owner request 2026-11-24): after a data refresh, say what
 * moved under the hand-written key points (Riot's values and tooltip for each
 * augment that has them, and the English LoL Wiki text) and what that did to
 * us: which point is now hidden, or that nothing depends on the change.
 *
 *   npx jiti scripts/guide_drift.ts --prev-augments OLD.json --prev-cdragon OLD.json \
 *     --json OUT.json --markdown OUT.md
 *
 * The previous files are the last publish (`git show HEAD:...`); without them
 * only the current state is reported. Reporting only: it never fails the run.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { guideEntries, guideStatus } from "../src/lib/augments/augment-guides";
import type { BasisFailure, RiotAugmentFields, RiotKey } from "../src/lib/augments/guide-basis";

type Augment = { slug: string; augmentId?: string; name?: string; name_zh_TW?: string; wikiDescription?: string };
type Snapshot = { entities?: { id: string; fields?: RiotAugmentFields }[] };

export type Change =
  | { kind: "riot"; key: RiotKey; was: number | string | null; now: number | string | null; uses: number[]; hid: number[] }
  | { kind: "tooltip" | "wiki"; removed: string[]; added: string[]; uses: number[]; hid: number[] };

export type GuideDrift = {
  slug: string;
  name: string;
  /** every point is checked against Riot's data; false: one hash over the whole wiki text */
  perPoint: boolean;
  shown: number[];
  hidden: { point: number; text: string; failures: BasisFailure[] }[];
  changes: Change[];
};

const readJson = <T,>(file: string | undefined): T | null => {
  if (!file || !existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf-8")) as T;
  } catch {
    return null;
  }
};

const sentences = (text: string | undefined | null) => (text ?? "").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
const segments = (tooltip: string | undefined | null) => (tooltip ?? "").split(/<br\s*\/?>/i).map((s) => s.trim()).filter(Boolean);

function textDiff(was: string[], now: string[]) {
  const before = new Set(was);
  const after = new Set(now);
  return { removed: was.filter((s) => !after.has(s)), added: now.filter((s) => !before.has(s)) };
}

function riotKeys(riot: RiotAugmentFields | null): Map<RiotKey, number | string> {
  const out = new Map<RiotKey, number | string>();
  for (const [k, v] of Object.entries(riot?.values ?? {})) out.set(`values:${k}`, v);
  for (const [k, v] of Object.entries(riot?.formulas ?? {})) out.set(`formulas:${k}`, v);
  return out;
}

/** What moved under each augment that has key points, and which points it hid. */
export function computeDrift(input: {
  augments: Augment[];
  riot: Map<string, RiotAugmentFields>;
  prevAugments?: Augment[] | null;
  prevRiot?: Map<string, RiotAugmentFields> | null;
}): GuideDrift[] {
  const bySlug = new Map(input.augments.map((a) => [a.slug, a]));
  const prevBySlug = new Map((input.prevAugments ?? []).map((a) => [a.slug, a]));
  const out: GuideDrift[] = [];
  for (const [slug, entry] of Object.entries(guideEntries())) {
    const augment = bySlug.get(slug);
    const riot = augment?.augmentId ? (input.riot.get(augment.augmentId) ?? null) : null;
    const status = guideStatus(slug, { wiki: augment?.wikiDescription, riot });
    if (!status) continue;
    const hiddenBy = (kind: BasisFailure["kind"], key?: RiotKey) =>
      status.hidden.filter((h) => h.failures.some((f) => f.kind === kind && (!key || (f.kind === "riot" && f.key === key)))).map((h) => h.point);
    const usesKey = (key: RiotKey) => (entry.basis ?? []).flatMap((b, i) => (b.riot && key in b.riot ? [i] : []));
    // points that quote a fragment of a sentence that changed
    const usesText = (kind: "tooltip" | "wiki", changed: string[]) =>
      (entry.basis ?? []).flatMap((b, i) => ((b[kind] ?? []).some((f) => changed.some((s) => s.includes(f) || f.includes(s))) ? [i] : []));

    const changes: Change[] = [];
    const prev = prevBySlug.get(slug);
    if (input.prevAugments && prev) {
      const prevRiot = prev.augmentId ? (input.prevRiot?.get(prev.augmentId) ?? null) : null;
      if (input.prevRiot) {
        const was = riotKeys(prevRiot);
        const now = riotKeys(riot);
        for (const key of new Set([...was.keys(), ...now.keys()])) {
          if (was.get(key) === now.get(key)) continue;
          // the points that use the key, and those it hid (none when the new value is the one the point states)
          const uses = usesKey(key);
          changes.push({ kind: "riot", key, was: was.get(key) ?? null, now: now.get(key) ?? null, uses, hid: uses.filter((p) => hiddenBy("riot", key).includes(p)) });
        }
        const tip = textDiff(segments(prevRiot?.tooltip), segments(riot?.tooltip));
        if (tip.removed.length || tip.added.length) {
          const uses = usesText("tooltip", [...tip.removed, ...tip.added]);
          const hid = hiddenBy("tooltip");
          changes.push({ kind: "tooltip", ...tip, uses: [...new Set([...uses, ...hid])].sort(), hid });
        }
      }
      const wiki = textDiff(sentences(prev.wikiDescription), sentences(augment?.wikiDescription));
      if (wiki.removed.length || wiki.added.length) {
        // a whole-text-hash entry: any wiki change hides every point
        const hid = entry.basis ? hiddenBy("wiki") : status.hidden.map((h) => h.point);
        const uses = entry.basis ? usesText("wiki", [...wiki.removed, ...wiki.added]) : hid;
        changes.push({ kind: "wiki", ...wiki, uses: [...new Set([...uses, ...hid])].sort(), hid });
      }
    }
    if (!changes.length && !status.hidden.length) continue;
    out.push({
      slug,
      name: augment?.name_zh_TW || augment?.name || slug,
      perPoint: !!entry.basis,
      shown: status.shown,
      hidden: status.hidden.map((h) => ({ point: h.point, text: entry.points["zh-TW"]?.[h.point] ?? entry.points.en[h.point], failures: h.failures })),
      changes,
    });
  }
  return out;
}

const quote = (s: string, max = 160) => `「${s.length > max ? `${s.slice(0, max)}…` : s}」`;
const nth = (points: number[]) => `第 ${points.map((p) => p + 1).join("、")} 點`;
function pointsLine(c: Change): string {
  if (c.hid.length) return `→ 隱藏${nth(c.hid)}`;
  if (c.uses.length) return `→ ${nth(c.uses)}依賴它，但仍成立（數值或句子與重點寫的一致），照常顯示`;
  return "→ 沒有攻略重點依賴它，無影響";
}

/** The report in zh-TW Markdown, for the run summary and the tracking issue; empty when nothing moved and nothing is hidden. */
export function driftMarkdown(drift: GuideDrift[], runUrl?: string): string {
  if (!drift.length) return "";
  const lines = ["## 攻略重點偵測", ""];
  for (const g of drift) {
    lines.push(`### ${g.name}（/augments/${g.slug}）`);
    lines.push(g.hidden.length ? `目前顯示 ${g.shown.length} 點，隱藏 ${g.hidden.length} 點。` : `${g.shown.length} 點都照常顯示。`);
    for (const c of g.changes) {
      if (c.kind === "riot") lines.push(`- Riot 數值 \`${c.key}\`：${c.was ?? "（無）"} → ${c.now ?? "（無）"} ${pointsLine(c)}`);
      else {
        const label = c.kind === "tooltip" ? "Riot 英文卡面" : "LoL Wiki 英文說明";
        for (const s of c.removed) lines.push(`- ${label}刪掉 ${quote(s)}`);
        for (const s of c.added) lines.push(`- ${label}新增 ${quote(s)}`);
        lines.push(`  ${pointsLine(c)}`);
      }
    }
    for (const h of g.hidden) {
      const why = h.failures.length
        ? h.failures
            .map((f) => (f.kind === "riot" ? `Riot 數值 \`${f.key}\` 寫的是 ${f.was}，現在是 ${f.now ?? "（無）"}` : `${f.kind === "tooltip" ? "Riot 卡面" : "Wiki"}找不到 ${quote(f.missing, 80)}`))
            .join("；")
        : "整段 Wiki 說明的 hash 變了（這組重點還沒有逐點綁定 Riot 數值）";
      lines.push(`- 第 ${h.point + 1} 點已隱藏：${quote(h.text, 80)}。原因：${why}`);
    }
    lines.push("");
  }
  lines.push("重新確認後，更新 `src/lib/augments/augment-guides.json` 該點的 `basis`（數值或句子），那一點就會重新顯示。");
  if (runUrl) lines.push("", `Run: ${runUrl}`);
  return lines.join("\n");
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function snapshotMap(snapshot: Snapshot | null): Map<string, RiotAugmentFields> {
  return new Map((snapshot?.entities ?? []).flatMap((e) => (e.fields ? [[e.id, e.fields] as const] : [])));
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith("guide_drift")) {
  const root = process.cwd();
  const augments = readJson<{ augments: Augment[] }>(path.join(root, "public/data/augments.json"))?.augments ?? [];
  const riot = snapshotMap(readJson<Snapshot>(path.join(root, "data/internal/cdragon-augment-latest.json")));
  const prevAugments = readJson<{ augments: Augment[] }>(arg("prev-augments"))?.augments ?? null;
  const prevSnapshot = readJson<Snapshot>(arg("prev-cdragon"));
  const drift = computeDrift({ augments, riot, prevAugments, prevRiot: prevSnapshot ? snapshotMap(prevSnapshot) : null });
  const json = arg("json");
  if (json) writeFileSync(json, `${JSON.stringify(drift, null, 2)}\n`);
  const md = driftMarkdown(drift, process.env.RUN_URL);
  const mdFile = arg("markdown");
  if (mdFile) writeFileSync(mdFile, md);
  const hidden = drift.reduce((n, g) => n + g.hidden.length, 0);
  console.log(`key points: ${drift.length} augment(s) with changes or hidden points, ${hidden} point(s) hidden`);
  if (!mdFile && md) console.log(md);
}
