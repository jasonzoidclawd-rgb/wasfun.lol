/**
 * Runs once when the site server starts (Next.js instrumentation). It only
 * starts background loops and must return at once: the server waits for it
 * before it answers its first request.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startSiteLive } = await import("./lib/vitals/site-live");
  startSiteLive();
}
