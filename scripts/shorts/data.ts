/** Reads the site's data files for the clip tools. Everything here is read-only. */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { AugmentRowLike } from "./facts";
import type { ExplainerLabels } from "./explainer";
import type { DataContext, LocaleMessages } from "./formats";
import type { HeadlinersFileLike } from "./headliners";
import type { RewordEventLike } from "./reword";
import type { Locale, NamedRow, PatchLabels, PatchNoteLike } from "./storyboards";

export const REPO_ROOT = path.resolve(__dirname, "../..");

export function readRepoJson<T>(rel: string): T {
  return JSON.parse(readFileSync(path.join(REPO_ROOT, rel), "utf8")) as T;
}

export function rowsOf<T>(rel: string, key: string): T[] {
  const data = readRepoJson<Record<string, unknown> | T[]>(rel);
  return Array.isArray(data) ? data : ((data as Record<string, T[]>)[key] ?? []);
}

export function loadAugments(): AugmentRowLike[] {
  return rowsOf<AugmentRowLike>("public/data/augments.json", "augments");
}

type Messages = {
  bc: { rarity: Record<string, string>; kitTag: Record<string, string> };
  augList: Record<string, string>;
  patchNotes: PatchLabels & { objectTypes: Record<string, string> } & Record<string, unknown>;
};

export function loadMessages(locale: Locale): Messages {
  return readRepoJson<Messages>(`messages/${locale}.json`);
}

export function explainerLabels(locale: Locale): ExplainerLabels {
  const m = loadMessages(locale);
  return {
    rarity: m.bc.rarity,
    kitTag: m.bc.kitTag,
    types: { quest: m.augList.type_quest, ability: m.augList.type_ability },
    cooldown: m.patchNotes.fields.cooldown ?? "Cooldown",
  };
}

export function localeMessages(locale: Locale): LocaleMessages {
  const m = loadMessages(locale);
  return {
    explainer: explainerLabels(locale),
    reword: { rarity: m.bc.rarity, augment: m.patchNotes.objectTypes.augment, item: m.patchNotes.objectTypes.item },
    patch: { fields: m.patchNotes.fields, sections: m.patchNotes.sections, kinds: m.patchNotes.kinds },
  };
}

function loadHeadliners(): HeadlinersFileLike | null {
  try {
    return readRepoJson<HeadlinersFileLike>("public/data/headliners.json");
  } catch {
    return null;
  }
}

/** Everything the formats need, read once from the repo's data files. */
export function loadDataContext(): DataContext {
  const augments = loadAugments();
  const pbe = readRepoJson<{ events?: RewordEventLike[] }>("public/data/pbe-preview.json");
  return {
    augments,
    pbeEvents: (pbe.events ?? []) as DataContext["pbeEvents"],
    patches: rowsOf<PatchNoteLike>("public/data/patch-notes.json", "patches"),
    catalogs: {
      champions: rowsOf<NamedRow>("public/data/champions.json", "champions"),
      augments: augments as unknown as NamedRow[],
      items: rowsOf<NamedRow>("public/data/items.json", "items"),
    },
    headliners: loadHeadliners(),
    messages: localeMessages,
  };
}
