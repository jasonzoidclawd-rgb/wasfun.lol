/** What a link may pass as `prefetch`: Next's values, or nothing. */
export type PrefetchProp = boolean | "auto" | null | undefined;

/**
 * The `prefetch` a link hands the router. Next's default fetches the page
 * behind every link as it scrolls into view: on the champion list that was
 * 51 requests (about 2 MB) before the reader did anything and about 170 after
 * scrolling the page, each one served by the origin, and none of it made a
 * champion page open sooner (that page is rendered per request). A link now
 * fetches nothing until the reader points at it (hover, keyboard focus or
 * touch), which still gives the fetch a head start on the click.
 */
export function prefetchMode(explicit: PrefetchProp, intent: boolean): boolean | "auto" | null {
  if (explicit !== undefined) return explicit;
  return intent ? null : false;
}
