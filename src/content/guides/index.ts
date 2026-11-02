import type { Guide } from "@/lib/guides/catalog";
import { bestAugmentsForMarksmen } from "./best-augments-for-marksmen";
import { rumbleBeesCombo } from "./rumble-bees-combo";

/** Every published guide. A new guide is a module in this folder, added here. */
export const GUIDES: Guide[] = [bestAugmentsForMarksmen, rumbleBeesCombo];
