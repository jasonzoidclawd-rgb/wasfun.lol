import type { Guide } from "@/lib/guides/catalog";
import { bestAugmentsForMarksmen } from "./best-augments-for-marksmen";
import { patch2622NewAugments } from "./patch-26-22-new-augments";
import { rumbleBeesCombo } from "./rumble-bees-combo";
import { tristanaDrawYourSword } from "./tristana-draw-your-sword";
import { masterYiThirdTimesTheHarm } from "./master-yi-third-times-the-harm";
import { drMundoBees } from "./dr-mundo-bees";
import { aramMayhem40 } from "./aram-mayhem-4-0";
import { aramMayhemOverlayAppsCompared } from "./aram-mayhem-overlay-apps-compared";
import { aramMayhemBeginnersGuide } from "./aram-mayhem-beginners-guide";
import { bestAugmentsForMages } from "./best-augments-for-mages";

/** Every published guide. A new guide is a module in this folder, added here. */
export const GUIDES: Guide[] = [
  aramMayhemBeginnersGuide,
  bestAugmentsForMages,
  bestAugmentsForMarksmen,
  rumbleBeesCombo,
  patch2622NewAugments,
  tristanaDrawYourSword,
  masterYiThirdTimesTheHarm,
  drMundoBees,
  aramMayhem40,
  aramMayhemOverlayAppsCompared,
];
