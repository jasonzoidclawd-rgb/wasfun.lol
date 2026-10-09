/**
 * `beforeSend` for Vercel Web Analytics and Speed Insights: both scripts send
 * the full `location.href`, so drop the query string and fragment before
 * anything leaves the browser. The privacy page promises "the page", and a
 * future share link, search box or auth redirect must not put user-controlled
 * text into Vercel's records. (Hobby has no UTM reporting, and the community
 * posts link plain URLs, so no attribution is lost.)
 */
export function withoutQueryOrFragment<T extends { url: string }>(event: T): T {
  const cut = event.url.search(/[?#]/);
  return cut === -1 ? event : { ...event, url: event.url.slice(0, cut) };
}
