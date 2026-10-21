/**
 * The clip formats behind one interface: list what the data can support, and turn one
 * candidate id into a storyboard plus the input for its posting package. Pure given a
 * DataContext, so tests run it on small fixtures and the CLI on the repo's data.
 *
 *   augment:<slug>               "What does X do?"       (augments.json, live augments)
 *   reword:<augment|item>:<slug> before/after wording     (pbe-preview.json text events)
 *   patch:<version>              patch-day changes        (patch-notes.json)
 *   pbe-new                      new PBE augments         (gated: names only until text exists)
 *   headliner:all                every Headliner band     (headliners.json, Riot's client text)
 */

import { buildAugmentExplainerStoryboard, type ExplainerLabels } from "./explainer";
import { assessHeadliners, buildHeadlinersStoryboard, type HeadlinersFileLike } from "./headliners";
import { assessAugmentExplainer, hasUnresolvedTokens, rankAugmentExplainers, type AugmentRowLike, type Candidate } from "./facts";
import type { PackageInput } from "./package";
import { assessReword, buildRewordStoryboard, rankRewords, type RewordCatalogs, type RewordEventLike, type RewordLabels } from "./reword";
import {
  buildPatchDayStoryboard,
  type Locale,
  type NamedRow,
  type PatchLabels,
  type PatchNoteLike,
  type Storyboard,
} from "./storyboards";

export interface LocaleMessages {
  explainer: ExplainerLabels;
  reword: RewordLabels;
  patch: PatchLabels;
}

export interface DataContext {
  augments: AugmentRowLike[];
  pbeEvents: (RewordEventLike & { after: Record<string, unknown> })[];
  patches: PatchNoteLike[];
  catalogs: { champions: NamedRow[]; augments: NamedRow[]; items: NamedRow[] };
  /** public/data/headliners.json, or null when the file is missing. */
  headliners?: HeadlinersFileLike | null;
  messages: (locale: Locale) => LocaleMessages;
}

export interface PlannedClip {
  storyboard: Storyboard;
  package: PackageInput;
  score: number;
  notes: string[];
}

export type PlanResult = { ok: true; clip: PlannedClip } | { ok: false; reasons: string[] };

/** A patch-day clip needs at least this many clean rows to be worth a viewer's time. */
export const MIN_PATCH_ROWS = 3;

const rewordCatalogs = (ctx: DataContext): RewordCatalogs => ({
  augments: ctx.augments.map((a) => ({ slug: a.slug, name: a.name, rarity: a.rarity, augmentId: a.augmentId, icon: a.icon })),
  items: ctx.catalogs.items.map((i) => ({ id: i.id ?? "", name: i.name, icon: i.icon })),
});

function rowCount(storyboard: Storyboard): number {
  return storyboard.scenes.reduce((n, scene) => n + (scene.type === "list" ? scene.items.length : 0), 0);
}

function planPatch(version: string, locale: Locale, ctx: DataContext): PlanResult {
  const patch = version === "latest" ? ctx.patches[0] : ctx.patches.find((p) => p.version === version);
  if (!patch) return { ok: false, reasons: [`no patch ${version} in patch-notes.json`] };
  const messages = ctx.messages(locale);
  const storyboard = buildPatchDayStoryboard({ patch, catalogs: ctx.catalogs, labels: messages.patch, locale });
  const rows = storyboard ? rowCount(storyboard) : 0;
  if (!storyboard || rows < MIN_PATCH_ROWS) {
    return { ok: false, reasons: [`only ${rows} clean change${rows === 1 ? "" : "s"} in patch ${patch.version} (needs ${MIN_PATCH_ROWS})`] };
  }
  return {
    ok: true,
    clip: {
      storyboard: { ...storyboard, id: `patch:${patch.version}` },
      package: { id: `patch:${patch.version}`, kind: "patch-day", locale, subject: patch.version, pagePath: "/patch-notes" },
      score: rows * 5,
      notes: ["numbers come from a CommunityDragon diff: check each row against Riot's notes"],
    },
  };
}

function planHeadliners(locale: Locale, ctx: DataContext): PlanResult {
  const assessed = assessHeadliners(ctx.headliners, locale);
  if (!assessed.ok) return { ok: false, reasons: assessed.reasons };
  return {
    ok: true,
    clip: {
      storyboard: { ...buildHeadlinersStoryboard(assessed.facts, locale), id: "headliner:all" },
      package: {
        id: "headliner:all",
        kind: "headliners",
        locale,
        subject: "Headliners",
        pagePath: "/headliners",
        fallbackText: assessed.facts.fallbackText,
      },
      score: assessed.score,
      notes: assessed.notes,
    },
  };
}

/** Plans one candidate, or says why it is blocked. */
export function planCandidate(id: string, locale: Locale, ctx: DataContext): PlanResult {
  const [format, a, b] = id.split(":");
  if (format === "augment" && a) {
    const row = ctx.augments.find((x) => x.slug === a);
    if (!row) return { ok: false, reasons: [`no augment "${a}" in augments.json`] };
    const assessed = assessAugmentExplainer(row, locale);
    if (!assessed.ok) return { ok: false, reasons: assessed.reasons };
    return {
      ok: true,
      clip: {
        storyboard: buildAugmentExplainerStoryboard(assessed.facts, locale, ctx.messages(locale).explainer),
        package: {
          id,
          kind: "augment-explainer",
          locale,
          subject: assessed.facts.displayName,
          pagePath: `/augments/${assessed.facts.slug}`,
          fallbackText: assessed.facts.fallbackText,
        },
        score: assessed.score,
        notes: assessed.notes,
      },
    };
  }
  if (format === "reword" && a && b) {
    const event = ctx.pbeEvents.find((e) => e.entity_type === a && e.slug === b && e.change_kind === "text");
    if (!event) return { ok: false, reasons: [`no text change for ${a} "${b}" on the PBE`] };
    const assessed = assessReword(event, locale, rewordCatalogs(ctx));
    if (!assessed.ok) return { ok: false, reasons: assessed.reasons };
    return {
      ok: true,
      clip: {
        storyboard: buildRewordStoryboard(assessed.facts, locale, ctx.messages(locale).reword),
        package: { id, kind: "reword", locale, subject: assessed.facts.displayName, pagePath: "/patch-notes" },
        score: assessed.score,
        notes: assessed.notes,
      },
    };
  }
  if (format === "patch" && a) return planPatch(a, locale, ctx);
  if (format === "headliner" && a === "all") return planHeadliners(locale, ctx);
  if (format === "pbe-new") return { ok: false, reasons: [pbeNewStatus(ctx).reason] };
  return { ok: false, reasons: [`unknown candidate "${id}"`] };
}

/** How many PBE additions have text a viewer could read (never guessed from names). */
export function pbeNewStatus(ctx: DataContext): { added: number; withText: number; reason: string } {
  const added = ctx.pbeEvents.filter((e) => e.entity_type === "augment" && e.change_kind === "added");
  const withText = added.filter((e) => {
    const tooltip = e.after?.tooltip;
    return typeof tooltip === "string" && tooltip.trim() && !hasUnresolvedTokens(tooltip);
  }).length;
  const reason = !added.length
    ? "no augments added on the PBE"
    : withText === 0
      ? `${added.length} augments added on the PBE, none with readable text yet (names and rarity only)`
      : `${added.length} augments added on the PBE, ${withText} with readable text; no builder for PBE text yet`;
  return { added: added.length, withText, reason };
}

/** Everything the data can support, ready ones first within each format. */
export function listCandidates(locale: Locale, ctx: DataContext): Candidate[] {
  const out: Candidate[] = [];
  out.push(...rankAugmentExplainers(ctx.augments, locale));
  out.push(...rankRewords(ctx.pbeEvents, locale, rewordCatalogs(ctx)));
  for (const patch of ctx.patches.slice(0, 1)) {
    const planned = planPatch(patch.version, locale, ctx);
    out.push(
      planned.ok
        ? { id: `patch:${patch.version}`, format: "patch-day", label: `Patch ${patch.version}`, ready: true, score: planned.clip.score, reasons: [], notes: planned.clip.notes }
        : { id: `patch:${patch.version}`, format: "patch-day", label: `Patch ${patch.version}`, ready: false, score: 0, reasons: planned.reasons, notes: [] },
    );
  }
  const headliners = planHeadliners(locale, ctx);
  out.push(
    headliners.ok
      ? { id: "headliner:all", format: "headliners", label: "Every Headliner band", ready: true, score: headliners.clip.score, reasons: [], notes: headliners.clip.notes }
      : { id: "headliner:all", format: "headliners", label: "Every Headliner band", ready: false, score: 0, reasons: headliners.reasons, notes: [] },
  );
  const pbe = pbeNewStatus(ctx);
  out.push({ id: "pbe-new", format: "pbe-new", label: "New PBE augments", ready: false, score: 0, reasons: [pbe.reason], notes: [] });
  return out;
}
