import { readFileSync } from "node:fs";
import path from "node:path";
import rawInteractions from "./verified-interactions.json";
import { basisFailures, type BasisContext, type PointBasis } from "./guide-basis";
import { riotAugmentRecord } from "./riot-augment-record";

export type InteractionSourceSpec =
  | { kind: "patchNotes"; patch: string }
  | { kind: "wiki" };

export type PatchNoteBasis = {
  patch: string;
  augmentId: string;
  fragment: string;
};

export type InteractionBasis = {
  self?: PointBasis;
  partners?: Record<string, PointBasis>;
  patchNote?: PatchNoteBasis;
};

export type InteractionRowSpec = {
  targets: string[];
  topic?: Record<string, string>;
  source: InteractionSourceSpec;
  basis: InteractionBasis;
  text: Record<string, string>;
};

export type InteractionContext = {
  bySlug: Map<string, BasisContext>;
  /** `${patch}:${augmentId}` -> Riot's own English bullets in changed-augments.json */
  riotLines: Map<string, string[]>;
  /** patch -> Riot's English patch-notes URL */
  patchUrls: Map<string, string | null>;
};

export type VerifiedInteraction = {
  targets: string[];
  topic: string | null;
  source:
    | { kind: "patchNotes"; patch: string; url: string | null }
    | { kind: "wiki" };
  text: string;
};

const ENTRIES = (rawInteractions as unknown as { augments: Record<string, InteractionRowSpec[]> }).augments;

type ChangedPatch = {
  sources?: { patchNotes?: string | null };
  riotLines?: Record<string, string[]>;
};

let cachedChanged: { riotLines: Map<string, string[]>; patchUrls: Map<string, string | null> } | null = null;

function loadChangedNotes() {
  if (cachedChanged) return cachedChanged;
  const riotLines = new Map<string, string[]>();
  const patchUrls = new Map<string, string | null>();
  try {
    const file = path.join(process.cwd(), "data", "internal", "changed-augments.json");
    const doc = JSON.parse(readFileSync(file, "utf-8")) as { patches?: Record<string, ChangedPatch> };
    for (const [patch, entry] of Object.entries(doc.patches ?? {})) {
      patchUrls.set(patch, entry.sources?.patchNotes ?? null);
      for (const [augmentId, lines] of Object.entries(entry.riotLines ?? {})) {
        riotLines.set(`${patch}:${augmentId}`, lines);
      }
    }
  } catch {
    // missing file hides any patchNote-backed interaction rather than showing it unchecked
  }
  cachedChanged = { riotLines, patchUrls };
  return cachedChanged;
}

export function buildInteractionContext(
  augments: { slug: string; augmentId?: string; wikiDescription?: string }[],
): InteractionContext {
  const bySlug = new Map<string, BasisContext>();
  for (const a of augments) {
    bySlug.set(a.slug, { wiki: a.wikiDescription, riot: riotAugmentRecord(a.augmentId) });
  }
  const { riotLines, patchUrls } = loadChangedNotes();
  return { bySlug, riotLines, patchUrls };
}

function formatBasisFailure(prefix: string, f: ReturnType<typeof basisFailures>[number]): string {
  if (f.kind === "riot") return `${prefix}riot ${f.key}: was ${f.was}, now ${f.now ?? "missing"}`;
  return `${prefix}${f.kind} missing: "${f.missing.slice(0, 80)}"`;
}

/** Human- and model-readable reasons an interaction row is hidden; empty while every basis holds. */
export function interactionRowFailures(slug: string, row: InteractionRowSpec, ctx: InteractionContext): string[] {
  const { self, partners, patchNote } = row.basis;
  const selfSize =
    Object.keys(self?.riot ?? {}).length + (self?.tooltip?.length ?? 0) + (self?.wiki?.length ?? 0);
  const partnerSize = Object.values(partners ?? {}).reduce(
    (n, b) => n + Object.keys(b.riot ?? {}).length + (b.tooltip?.length ?? 0) + (b.wiki?.length ?? 0),
    0,
  );
  if (selfSize + partnerSize + (patchNote ? 1 : 0) === 0) return ["no basis recorded"];

  const reasons: string[] = [];
  if (self) {
    const selfCtx = ctx.bySlug.get(slug);
    if (!selfCtx) reasons.push(`missing augment context: ${slug}`);
    else for (const f of basisFailures(self, selfCtx)) reasons.push(formatBasisFailure("", f));
  }
  for (const [partnerSlug, partnerBasis] of Object.entries(partners ?? {})) {
    const partnerCtx = ctx.bySlug.get(partnerSlug);
    if (!partnerCtx) reasons.push(`missing partner augment: ${partnerSlug}`);
    else for (const f of basisFailures(partnerBasis, partnerCtx)) reasons.push(formatBasisFailure(`${partnerSlug} `, f));
  }
  if (patchNote) {
    const lines = ctx.riotLines.get(`${patchNote.patch}:${patchNote.augmentId}`) ?? [];
    if (!lines.some((line) => line.includes(patchNote.fragment))) {
      reasons.push(`patchNote ${patchNote.patch}:${patchNote.augmentId} missing: "${patchNote.fragment.slice(0, 80)}"`);
    }
  }
  return reasons;
}

function rowHolds(slug: string, row: InteractionRowSpec, ctx: InteractionContext): boolean {
  return interactionRowFailures(slug, row, ctx).length === 0;
}

/** Verified interactions for this augment in this language whose basis still holds; null when none stand. */
export function verifiedInteractions(
  slug: string,
  ctx: InteractionContext,
  locale: string,
): VerifiedInteraction[] | null {
  const rows = ENTRIES[slug];
  if (!rows?.length) return null;
  const out: VerifiedInteraction[] = [];
  for (const row of rows) {
    const text = row.text[locale];
    if (!text || !rowHolds(slug, row, ctx)) continue;
    out.push({
      targets: row.targets,
      topic: row.topic?.[locale] ?? null,
      source:
        row.source.kind === "patchNotes"
          ? { kind: "patchNotes", patch: row.source.patch, url: ctx.patchUrls.get(row.source.patch) ?? null }
          : { kind: "wiki" },
      text,
    });
  }
  return out.length ? out : null;
}

export const verifiedInteractionEntries = (): Readonly<Record<string, InteractionRowSpec[]>> => ENTRIES;
