import { mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const overlayRoot = path.resolve(__dirname, "..");
const sourceRoot = path.resolve(overlayRoot, "..", "data", "internal");
const targetRoot = path.resolve(overlayRoot, "public", "data");
const abilityTargetRoot = path.join(targetRoot, "abilities");
import {
  dataVersion,
  championTiers,
  compactAugment,
  compactChampion,
} from "./overlay-payload.mjs";

export { championTiers };

function readJson(filename) {
  return JSON.parse(readFileSync(path.join(sourceRoot, filename), "utf-8"));
}

async function main() {
  const champions = readJson("champions.json").champions ?? [];
  const augmentsDoc = readJson("augments.json");
  const augments = augmentsDoc.augments ?? [];
  const abilities = readJson("abilities.json").profiles ?? {};
  const feedPath = path.join(sourceRoot, "champion-build-feed.json");
  const tiers = championTiers(existsSync(feedPath) ? readJson("champion-build-feed.json") : null, augments);

  await rm(targetRoot, { recursive: true, force: true });
  await mkdir(abilityTargetRoot, { recursive: true });

  // No combos or pool rules: they are member tier, the installers are public, and nothing
  // the overlay shows reads them (overlay-engine.test.ts compares the card lookup).
  await Promise.all([
    writeFile(
      path.join(targetRoot, "champions.json"),
      JSON.stringify({ champions: champions.map(compactChampion) }),
    ),
    writeFile(
      path.join(targetRoot, "augments.json"),
      JSON.stringify({ augments: augments.map(compactAugment) }),
    ),
    writeFile(path.join(targetRoot, "champion-tiers.json"), JSON.stringify(tiers)),
    // Which data this bundle is, for the app to compare with a downloaded update.
    writeFile(path.join(targetRoot, "data-version.json"), JSON.stringify(dataVersion(augmentsDoc))),
  ]);

  await Promise.all(
    Object.entries(abilities).map(([slug, profile]) =>
      writeFile(path.join(abilityTargetRoot, `${slug}.json`), JSON.stringify(profile)),
    ),
  );
}

if (process.argv[1] === __filename) await main();
