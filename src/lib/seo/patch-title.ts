import { getTranslations } from "next-intl/server";
import { readPatchClocks } from "@/lib/data/clocks";

/**
 * Appends "· Patch 26.20" (localized) to a page title. Searchers type the patch
 * ("aram mayhem tier list 26.21"), so pages ranked from statistics carry it.
 * The statistics clock, not the game's, because the grades on the page were
 * built from that patch's games; it moves when the provider publishes the new
 * patch. No known patch leaves the title as it is.
 */
export function titleWithPatch(title: string, patch: string | null, label: (patch: string) => string): string {
  return patch ? `${title} · ${label(patch)}` : title;
}

export async function statisticsPatchTitle(locale: string, title: string): Promise<string> {
  const [{ statisticsPatch }, t] = await Promise.all([
    readPatchClocks(),
    getTranslations({ locale, namespace: "common" }),
  ]);
  return titleWithPatch(title, statisticsPatch, (patch) => t("patchLabel", { patch }));
}
