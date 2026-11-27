import { FEEDBACK_KINDS, type FeedbackKind } from "./limits";

/** What the link that opened the form says the report is about (ReportLink, the overlay's tray). */
export type Context = { page: string | null; source: "web" | "overlay"; version: string | null };

/** The form's starting kind and context from its own address, else the page the visitor came from. */
export function readContext(href: string, referrer: string): { kind: FeedbackKind | null; context: Context } {
  const url = new URL(href);
  const params = url.searchParams;
  const kind = (FEEDBACK_KINDS as readonly string[]).includes(params.get("kind") ?? "") ? (params.get("kind") as FeedbackKind) : null;
  const source = params.get("source") === "overlay" ? "overlay" : "web";
  let page: string | null = null;
  const from = params.get("from");
  if (from && /^\/[\w\-./%]{0,200}$/.test(from)) page = from;
  else if (referrer) {
    try {
      const ref = new URL(referrer);
      if (ref.origin === url.origin && !ref.pathname.endsWith("/feedback")) page = ref.pathname + ref.search;
    } catch {
      // no usable referrer: the report goes without a page
    }
  }
  return { kind, context: { page, source, version: source === "overlay" ? params.get("version") : null } };
}
