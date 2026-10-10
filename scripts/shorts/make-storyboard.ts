/**
 * Write a short-video storyboard from the site's own data.
 *
 *   npx jiti scripts/shorts/make-storyboard.ts pbe   <locale> [--out sb.json]
 *   npx jiti scripts/shorts/make-storyboard.ts patch <locale> [--patch 26.21] [--out sb.json]
 *
 * Then: node scripts/shorts/render-short.mjs sb.json clip.mp4 --base https://wasfun.lol
 * Exit code 3 means the data holds nothing worth a clip.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  LOCALES,
  buildPatchDayStoryboard,
  buildPbePreviewStoryboard,
  type Locale,
  type NamedRow,
  type PatchLabels,
  type PatchNoteLike,
  type PbePreviewLike,
} from "./storyboards";

const root = path.resolve(__dirname, "../..");
const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const [format, localeArg] = args;
const out = option("out") ?? `storyboard-${format}-${localeArg}.json`;

if (!["pbe", "patch"].includes(format) || !LOCALES.includes(localeArg as Locale)) {
  console.error(`usage: make-storyboard.ts <pbe|patch> <${LOCALES.join("|")}> [--patch 26.21] [--out file.json]`);
  process.exit(2);
}
const locale = localeArg as Locale;

const readJson = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), "utf8")) as T;
const rows = <T>(rel: string, key: string): T[] => {
  const data = readJson<Record<string, unknown> | T[]>(rel);
  return Array.isArray(data) ? data : ((data as Record<string, T[]>)[key] ?? []);
};

let storyboard;
if (format === "pbe") {
  storyboard = buildPbePreviewStoryboard(readJson<PbePreviewLike>("public/data/pbe-preview.json"), locale);
} else {
  const notes = readJson<{ patches: PatchNoteLike[] }>("public/data/patch-notes.json").patches;
  const wanted = option("patch");
  const patch = wanted ? notes.find((p) => p.version === wanted) : notes[0];
  if (!patch) {
    console.error(`no patch ${wanted ?? "(latest)"} in public/data/patch-notes.json`);
    process.exit(2);
  }
  const messages = readJson<{ patchNotes: PatchLabels & Record<string, unknown> }>(`messages/${locale}.json`).patchNotes;
  storyboard = buildPatchDayStoryboard({
    patch,
    catalogs: {
      champions: rows<NamedRow>("public/data/champions.json", "champions"),
      augments: rows<NamedRow>("public/data/augments.json", "augments"),
      items: rows<NamedRow>("public/data/items.json", "items"),
    },
    labels: { fields: messages.fields, sections: messages.sections, kinds: messages.kinds },
    locale,
  });
}

if (!storyboard) {
  console.error("nothing to show for this data; no storyboard written");
  process.exit(3);
}
writeFileSync(out, JSON.stringify(storyboard, null, 2) + "\n");
const seconds = storyboard.scenes.reduce((sum, scene) => sum + scene.dur, 0);
console.error(`wrote ${out}: ${storyboard.scenes.length} scenes, ${seconds.toFixed(1)}s`);
