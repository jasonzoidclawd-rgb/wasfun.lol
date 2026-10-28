import type { Letter } from "@/lib/score/grade";
import type { TierLetter } from "@/lib/stats/tier-letter";

/** The champion tier badge each letter wears (globals.css `.tier-*`): one palette for one letter. */
const TIER_CLASS: Record<Letter | TierLetter, string> = { "S+": "tier-god", S: "tier-strong", A: "tier-good", B: "tier-avg", C: "tier-weak", D: "tier-weak" };

/**
 * A grade letter, dressed as a champion tier badge (Oswald, chrome ring, the
 * same palette). Shape and text carry the grade, not only colour: ringed for
 * well-measured, plain outline for thin data, dashed for estimated from other
 * champions. The letter is always real text; the label says what it means.
 */
export function LetterChip({
  letter,
  estimated = false,
  thin = false,
  label,
  size = "md",
  kind = "option",
}: {
  letter: Letter | TierLetter;
  estimated?: boolean;
  thin?: boolean;
  label: string;
  size?: "sm" | "md" | "lg";
  /**
   * "champion": graded from the champion's own win rate. The augment-statistics
   * kill switch leaves these on; every other letter comes from augment or item
   * statistics and goes with the switch (scripts/verify_kill_switch.py).
   */
  kind?: "option" | "champion";
}) {
  const open = estimated || thin;
  const cls = ["grade-chip", TIER_CLASS[letter], `is-${letter.replace("+", "plus")}`, open ? "is-open" : "", estimated ? "is-dashed" : "", size === "lg" ? "is-lg" : size === "sm" ? "is-sm" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={cls} role="img" aria-label={label} data-grade={letter} data-grade-kind={kind}>
      <span aria-hidden="true">{letter}</span>
    </span>
  );
}
