/**
 * No request waits on Supabase for long. Its auth client retries a failed
 * token refresh with exponential backoff for up to 30 s (auth-js
 * `_refreshAccessToken`), and a paused or unreachable project fails every call
 * that way: on 2026-10-08 that held every signed-in page for ~25 s. Auth work
 * races this deadline and falls back (signed out / not a member) instead.
 */
export const AUTH_DEADLINE_MS = 1500;

export function withDeadline<T>(work: PromiseLike<T>, fallback: T, ms: number = AUTH_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([Promise.resolve(work).then((v) => v, () => fallback), late]).finally(() => clearTimeout(timer));
}
