import { readPatchNotesFile } from "@/lib/data/read-public-file";
import type { PatchMidPatchUpdates, PatchNotesData } from "@/lib/types";

export interface CurrentMidPatch {
  patch: string;
  updates: PatchMidPatchUpdates;
  sourceUrl?: string;
}

let current: Promise<CurrentMidPatch | null> | null = null;

/**
 * Server-only: Riot's hotfix section of the newest patch, read once per
 * process (the file is fixed for a deploy) so every champion, item and
 * augment page can check it without parsing the patch file again.
 */
export function loadCurrentMidPatch(): Promise<CurrentMidPatch | null> {
  current ??= readPatchNotesFile<PatchNotesData>()
    .then((data) => {
      const latest = data.patches[0];
      if (!latest?.midPatchUpdates?.entries.length) return null;
      return {
        patch: latest.version,
        updates: latest.midPatchUpdates,
        sourceUrl: latest.sourceUrl || data.sourceUrl,
      };
    })
    .catch(() => null);
  return current;
}
