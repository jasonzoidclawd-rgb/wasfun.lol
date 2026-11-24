import { readFileSync } from "node:fs";
import path from "node:path";
import type { RiotAugmentFields } from "./guide-basis";

type Snapshot = { entities?: { id: string; fields?: RiotAugmentFields }[] };

let byId: Map<string, RiotAugmentFields> | null = null;

/** Riot's own record for an augment (CommunityDragon latest, data/internal), or null when the snapshot lacks it. */
export function riotAugmentRecord(augmentId: string | null | undefined): RiotAugmentFields | null {
  if (!augmentId) return null;
  if (!byId) {
    byId = new Map();
    try {
      const file = path.join(process.cwd(), "data", "internal", "cdragon-augment-latest.json");
      const snapshot = JSON.parse(readFileSync(file, "utf-8")) as Snapshot;
      for (const e of snapshot.entities ?? []) if (e.fields) byId.set(e.id, e.fields);
    } catch {
      // no snapshot: every point that names a Riot value is hidden, never shown unchecked
    }
  }
  return byId.get(augmentId) ?? null;
}
