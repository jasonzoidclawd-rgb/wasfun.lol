import type { ItemClass } from "@/lib/items/catalog";

// Shared by the /items list (a client component) and the item pages (server),
// so it lives outside the "use client" module.

export const TAG_CHIP: Record<string, string> = {
  exclusive: "border-[oklch(0.74_0.19_295_/_0.6)] text-[var(--color-neon-primary)]",
  modified: "border-[#3b82f6]/60 text-[#93c5fd]",
  "quest-reward": "border-[#f5c451]/60 text-[#f5c451]",
};

export const TAG_LABEL_KEY: Record<string, string> = {
  exclusive: "exclusive",
  modified: "modified",
  "quest-reward": "questReward",
};

export const CLASS_LABEL_KEY: Record<ItemClass, string> = {
  legendary: "tierLegendary",
  boots: "tierBoots",
  component: "tabComponents",
  consumable: "catConsumable",
};
