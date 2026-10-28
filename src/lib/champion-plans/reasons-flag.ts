/**
 * Plan-tab reason lines from the champion's own numbers instead of kit tags.
 * Off unless WASFUN_PLAN_REASONS is exactly "empirical": the direction is the
 * owner's call (card of 2026-10-27), so production keeps kit reasons until then.
 */
export const planReasons = (): "kit" | "empirical" => (process.env.WASFUN_PLAN_REASONS === "empirical" ? "empirical" : "kit");
