import {
  readAugmentsFile,
  readChampionsFile,
  readItemsFile,
} from "@/lib/data/read-public-file";
import { buildPatchEntityIndex, type PatchEntityIndex } from "./entity-index";

type Rows = Parameters<typeof buildPatchEntityIndex>[0];

/** Server-only: icons and localized names for patch rows. A missing catalog
 * leaves its rows on their own names rather than failing the page. */
export async function loadPatchEntityIndex(): Promise<PatchEntityIndex> {
  const [champions, items, augments] = await Promise.all([
    readChampionsFile<{ champions: Rows["champions"] }>().catch(() => null),
    readItemsFile<{ items: Rows["items"] }>().catch(() => null),
    readAugmentsFile<{ augments: Rows["augments"] }>().catch(() => null),
  ]);
  return buildPatchEntityIndex({
    champions: champions?.champions,
    items: items?.items,
    augments: augments?.augments,
  });
}
