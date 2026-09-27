/**
 * Daily free champion plans (Broadcast). Anyone gets FREE_PLANS_ANON full
 * plans a day, signing in adds SIGN_IN_BONUS, members are unlimited.
 * Reopening a plan already opened today is free, the top pick in each rarity
 * is always free, and the count resets at local midnight.
 *
 * This is a soft meter: it lives in the visitor's browser. The graded sets it
 * meters are public on the Pick screen, so a server count would protect
 * nothing today; moving them behind the server is a ladder decision.
 */
export const FREE_PLANS_ANON = 3;
export const SIGN_IN_BONUS = 2;
export const METER_KEY = "wasfun:plan-meter";

export type MeterState = { day: string; opened: string[] };
export type Viewer = "anon" | "free" | "member";

export const dayKey = (now: Date): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

export function limitFor(viewer: Viewer): number {
  return viewer === "anon" ? FREE_PLANS_ANON : FREE_PLANS_ANON + SIGN_IN_BONUS;
}

/** Today's state: yesterday's opens don't count. */
export function today(state: MeterState | null, now: Date): MeterState {
  const day = dayKey(now);
  return state && state.day === day && Array.isArray(state.opened) ? state : { day, opened: [] };
}

/**
 * Open a champion's plan. Returns whether the full plan is visible and the
 * next state (unchanged when nothing was spent).
 */
export function openPlan(
  state: MeterState,
  slug: string,
  viewer: Viewer,
): { access: boolean; spent: boolean; state: MeterState; left: number; limit: number } {
  const limit = limitFor(viewer);
  if (viewer === "member") return { access: true, spent: false, state, left: Infinity, limit: Infinity };
  if (state.opened.includes(slug)) return { access: true, spent: false, state, left: Math.max(0, limit - state.opened.length), limit };
  if (state.opened.length < limit) {
    const next = { ...state, opened: [...state.opened, slug] };
    return { access: true, spent: true, state: next, left: limit - next.opened.length, limit };
  }
  return { access: false, spent: false, state, left: 0, limit };
}

export function left(state: MeterState, viewer: Viewer): number {
  return viewer === "member" ? Infinity : Math.max(0, limitFor(viewer) - state.opened.length);
}
