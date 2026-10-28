import type { PatchChange } from "@/lib/types";
import { normalizeChangeKind } from "./labels";

export type FileChangeKey = "fileAdded" | "fileRemoved" | "fileChanged";

const KEY_BY_KIND: Partial<Record<ReturnType<typeof normalizeChangeKind>, FileChangeKey>> = {
  added: "fileAdded",
  removed: "fileRemoved",
  changed: "fileChanged",
};

/**
 * The message key for a row the pipeline can only describe as added, removed or
 * changed in the game files. It stores one fixed English sentence for those
 * ("Removed in the CommunityDragon snapshot."); that is data text, so the page
 * says it itself in the reader's language. A row with metrics shows those
 * instead, and text a row carries in another language is real prose and stays.
 */
export function fileChangeKey(
  change: Pick<PatchChange, "kind" | "text" | "metrics">,
): FileChangeKey | null {
  if (change.metrics?.length) return null;
  const hasOwnLanguageText = Object.entries(change.text ?? {}).some(
    ([locale, value]) => locale !== "en" && Boolean(value),
  );
  if (hasOwnLanguageText) return null;
  return KEY_BY_KIND[normalizeChangeKind(change.kind)] ?? null;
}
