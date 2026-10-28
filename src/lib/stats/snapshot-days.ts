/**
 * Which earlier statistics snapshots a change may be measured against. Pure and
 * import-free, so the build-time scripts can use it too (they cannot resolve
 * the `@/` alias).
 */

/** How far back a change may reach: a stale comparison is not "the last update". */
export const MAX_COMPARE_GAP_DAYS = 7;

/**
 * The newest snapshot day strictly before the feed's data date and within
 * MAX_COMPARE_GAP_DAYS of it. Pure, so the choice is tested without the disk.
 */
export function previousSnapshotDays(days: string[], dataDate: string): string[] {
  const floor = new Date(Date.parse(`${dataDate}T00:00:00Z`) - MAX_COMPARE_GAP_DAYS * 864e5).toISOString().slice(0, 10);
  return days
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < dataDate && d >= floor)
    .sort()
    .reverse();
}
