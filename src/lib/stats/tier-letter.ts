/**
 * The provider's tier, 1 (strongest) to 5 (weakest), as the site's tier letters:
 * the one scale every champion and augment badge shows (scripts/champion_catalog_provider.py
 * TIER_BY_SOURCE_TIER is the Python twin).
 */
export type TierLetter = "S+" | "S" | "A" | "B" | "C";

const TIER_LETTER: Record<number, TierLetter> = { 1: "S+", 2: "S", 3: "A", 4: "B", 5: "C" };

export const tierLetter = (tier: number | null | undefined): TierLetter | null => (tier != null ? (TIER_LETTER[tier] ?? null) : null);
