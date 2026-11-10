import type { Locale } from "@/i18n/routing";
import { comparePatch, parsePatch } from "@/lib/patch";
import type { PatchNote, PatchNotesData } from "@/lib/types";

export function patchDetailRoute(version: string): string {
  return `/patch-notes/${encodeURIComponent(version)}`;
}

export function findPatchByVersion(
  data: PatchNotesData | null | undefined,
  version: string,
): PatchNote | null {
  return data?.patches.find((patch) => patch.version === version) ?? null;
}

/**
 * A well-formed patch older than everything in the data: it fell out of the
 * scraped window (scripts/scrape_patch_notes.py SCRAPE_N_PATCHES) and its URL
 * was indexed or shared. A newer or malformed version stays unknown (404), so
 * a future patch is never redirected before it exists.
 */
export function isAgedOutPatch(data: PatchNotesData | null | undefined, version: string): boolean {
  if (!parsePatch(version) || !data?.patches?.length) return false;
  return data.patches.every((patch) => comparePatch(version, patch.version) < 0);
}

export function buildPatchDetailStaticParams(
  data: PatchNotesData | null | undefined,
  locales: readonly Locale[],
): { locale: Locale; patch: string }[] {
  if (!data?.patches?.length) return [];
  return locales.flatMap((locale) =>
    data.patches.map((patch) => ({ locale, patch: patch.version })),
  );
}
