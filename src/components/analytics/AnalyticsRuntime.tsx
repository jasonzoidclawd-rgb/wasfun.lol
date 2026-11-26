"use client";

import { SpeedInsights } from "@vercel/speed-insights/next";
import { useLocale } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { useAdConsent } from "@/lib/ads/useAdConsent";
import { analyticsAllowed, enableAnalytics, enableGoogleAnalytics, isClickEvent, track, trackingAllowed } from "@/lib/analytics";
import { pageTemplate, pathWithoutLocale } from "@/lib/page-template";
import { useEffect, useRef } from "react";

type EntityDetail = {
  kind: "champion" | "augment";
  slug: string;
  event: "champion_open" | "augment_open";
};

const withoutLocale = pathWithoutLocale;

/** Scroll marks below GA4's own 90% `scroll` event, each sent once per page view. */
const SCROLL_MARKS = [
  [25, "scroll_25"],
  [50, "scroll_50"],
  [75, "scroll_75"],
] as const;

/** How long a `data-track-section` block must stay on screen to count as seen. */
const SECTION_DWELL_MS = 1000;

/** The block a link sits in: its `data-track-section`, "search" inside the search dialog, else "none". */
function sectionOf(element: Element): string {
  const block = element.closest<HTMLElement>("[data-track-section]");
  if (block?.dataset.trackSection) return block.dataset.trackSection;
  const dialog = element.closest('[role="dialog"]');
  return dialog instanceof HTMLElement && isCommandSearchDialog(dialog) ? "search" : "none";
}

function detailFromPath(pathname: string): EntityDetail | null {
  const parts = withoutLocale(pathname).split("/").filter(Boolean);
  if (parts.length !== 2) return null;

  if (parts[0] === "champions") {
    return { kind: "champion", slug: parts[1], event: "champion_open" };
  }
  if (parts[0] === "augments") {
    return { kind: "augment", slug: parts[1], event: "augment_open" };
  }
  return null;
}

function resultCount(dialog: HTMLElement): number {
  const resultsList = Array.from(dialog.children).find((child) =>
    typeof child.className === "string" && child.className.includes("max-h-[46vh]"),
  );
  if (!resultsList) return 0;

  // Search rows contain spans; the localized no-results state is a plain div.
  return Array.from(resultsList.children).filter((child) => child.querySelector("span")).length;
}

function isCommandSearchDialog(dialog: HTMLElement): boolean {
  return Array.from(dialog.querySelectorAll("div")).some(
    (element) => typeof element.className === "string" && element.className.includes("max-h-[46vh]"),
  );
}

function isSameOriginPath(href: string): string | null {
  try {
    const url = new URL(href, window.location.origin);
    return url.origin === window.location.origin ? withoutLocale(url.pathname) : null;
  } catch {
    return null;
  }
}

/**
 * vercelInsights: Speed Insights posts to /_vercel/speed-insights, which only
 * a Vercel deployment serves; the layout passes false on a self-hosted server.
 */
export function AnalyticsRuntime({ vercelInsights = false }: { vercelInsights?: boolean }) {
  const consent = useAdConsent();
  const locale = useLocale();
  const pathname = usePathname();
  const lastPageView = useRef<string | null>(null);
  const trackedEntity = useRef<string | null>(null);

  useEffect(() => {
    if (consent !== "denied") enableGoogleAnalytics();
  }, [consent]);

  useEffect(() => {
    if (consent === "denied" || !analyticsAllowed()) return;

    const pageKey = `${locale}:${pathname}`;
    if (lastPageView.current === pageKey) return;
    lastPageView.current = pageKey;
    enableAnalytics();
    track("page_view");
  }, [consent, locale, pathname]);

  useEffect(() => {
    if (consent === "denied" || !analyticsAllowed()) return;
    const detail = detailFromPath(pathname);
    if (!detail) return;

    const detailKey = `${locale}:${detail.event}:${detail.slug}`;
    if (trackedEntity.current === detailKey) return;
    let cancelled = false;

    void fetch(`/data/${detail.kind === "champion" ? "champions" : "augments"}.json`, {
      cache: "force-cache",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: unknown) => {
        if (cancelled || !payload || typeof payload !== "object") return;
        const rows = (payload as Record<string, unknown>)[detail.kind === "champion" ? "champions" : "augments"];
        if (!Array.isArray(rows) || !rows.some((row) => (
          row && typeof row === "object" && (row as { slug?: unknown }).slug === detail.slug
        ))) {
          return;
        }

        trackedEntity.current = detailKey;
        track(detail.event, { slug: detail.slug });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [consent, locale, pathname]);

  // How far down the page the reader scrolls. Only a real scroll counts, so a
  // page shorter than the screen never reports a depth it was not scrolled to.
  useEffect(() => {
    if (consent === "denied" || !trackingAllowed()) return;
    const sent = new Set<string>();
    let frame: number | null = null;
    // only scrolling after the reader's own input on this page counts: the
    // router's scroll to the top, a restored position or a page that grows
    // under a kept scroll position is not the reader scrolling
    let acted = false;
    const onInput = () => { acted = true; };
    const inputs = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    const measure = () => {
      frame = null;
      const root = document.documentElement;
      const height = Math.max(root.scrollHeight, document.body?.scrollHeight ?? 0);
      if (height <= 0) return;
      const depth = ((window.scrollY + window.innerHeight) / height) * 100;
      for (const [mark, event] of SCROLL_MARKS) {
        if (depth >= mark && !sent.has(event)) {
          sent.add(event);
          track(event);
        }
      }
    };
    const onScroll = () => {
      if (!acted) return;
      if (frame === null) frame = window.requestAnimationFrame(measure);
    };
    for (const type of inputs) window.addEventListener(type, onInput, { passive: true, capture: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      for (const type of inputs) window.removeEventListener(type, onInput, { capture: true });
      window.removeEventListener("scroll", onScroll);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [consent, locale, pathname]);

  // Which blocks of the page were actually on screen (data-track-section), once
  // per block per page view.
  useEffect(() => {
    if (consent === "denied" || !trackingAllowed() || typeof IntersectionObserver === "undefined") return;
    const seen = new Set<string>();
    const timers = new Map<Element, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const section = (entry.target as HTMLElement).dataset.trackSection;
        if (!section || seen.has(section)) continue;
        const pending = timers.get(entry.target);
        const onScreen = entry.isIntersecting
          && (entry.intersectionRatio >= 0.3 || entry.intersectionRect.height >= window.innerHeight * 0.5);
        if (onScreen && pending === undefined) {
          timers.set(entry.target, window.setTimeout(() => {
            timers.delete(entry.target);
            if (seen.has(section)) return;
            seen.add(section);
            track("section_view", { section });
          }, SECTION_DWELL_MS));
        } else if (!onScreen && pending !== undefined) {
          window.clearTimeout(pending);
          timers.delete(entry.target);
        }
      }
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.5] });
    // a block taller than the screen may never be 30% visible, so it also
    // counts once it fills half the screen
    const observed = new Set<Element>();
    const scan = () => {
      for (const block of document.querySelectorAll("[data-track-section]")) {
        if (observed.has(block)) continue;
        observed.add(block);
        observer.observe(block);
      }
    };
    scan();
    const rescan = window.setTimeout(scan, 1500);
    return () => {
      window.clearTimeout(rescan);
      for (const timer of timers.values()) window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [consent, locale, pathname]);

  useEffect(() => {
    if (consent === "denied" || !trackingAllowed()) return;

    let searchTimer: number | null = null;
    const onInput = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      const dialog = target.closest('[role="dialog"]');
      if (!(dialog instanceof HTMLElement)) return;
      if (!isCommandSearchDialog(dialog)) return;

      if (searchTimer !== null) window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        track("entity_search", { result_count: resultCount(dialog) });
      }, 250);
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const marked = target.closest("[data-track]");
      if (marked instanceof HTMLElement && isClickEvent(marked.dataset.track)) {
        // a <summary> counts only when it opens its <details>
        const details = marked.tagName === "SUMMARY" ? marked.parentElement : null;
        const { trackFrom: from, trackChannel: channel } = marked.dataset;
        const properties = from || channel ? { ...(from ? { from } : {}), ...(channel ? { channel } : {}) } : undefined;
        if (!(details instanceof HTMLDetailsElement && details.open)) track(marked.dataset.track, properties);
        return;
      }
      const anchor = target.closest("a");
      if (!(anchor instanceof HTMLAnchorElement)) return;

      const path = isSameOriginPath(anchor.href);
      if (!path) return;
      // language links are counted as locale_switch where they switch
      if (!path.startsWith("/api/") && !anchor.hasAttribute("hreflang")) {
        track("internal_link", { from: pageTemplate(window.location.pathname), to: pageTemplate(path), section: sectionOf(anchor) });
      }
      if (detailFromPath(window.location.pathname)?.kind === "augment") {
        track("augment_internal_link", { to: path.split("/")[1] || "home" });
        const guide = anchor.closest<HTMLElement>("[data-augment-guide]");
        if (guide && /^\/champions\/[a-z0-9-]+\/plan$/.test(path)) {
          track("augment_plan_click", { source_augment: guide.dataset.augmentGuide });
        }
      }
      // /companion now redirects to /pick; the overlay CTA is the overlay download
      if (path.startsWith("/api/downloads/overlay")) {
        track("overlay_cta_click");
      } else if (path === "/api/auth/signin") {
        track("signup_start");
      }
    };

    document.addEventListener("input", onInput);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("input", onInput);
      document.removeEventListener("click", onClick, true);
      if (searchTimer !== null) window.clearTimeout(searchTimer);
    };
  }, [consent]);

  // Real-user Core Web Vitals (Vercel Speed Insights) still wait for a stored
  // "granted" choice, which nothing on the site records yet.
  return vercelInsights && consent === "granted" ? <SpeedInsights /> : null;
}
