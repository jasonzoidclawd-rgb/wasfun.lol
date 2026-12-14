"use client";

import { routing } from "@/i18n/routing";
import { CONSENT_STORAGE_KEY, parseStoredConsent } from "@/lib/ads/consent";
import { PAGE_TEMPLATES } from "@/lib/page-template";
import { COMMUNITY_CHANNEL_IDS, COMMUNITY_SOURCES } from "@/lib/community/channels";

export const ANALYTICS_EVENTS = [
  "page_view",
  "entity_search",
  "champion_open",
  "augment_open",
  "overlay_cta_click",
  "signup_start",
  "signup_complete",
  "ad_slot_viewable",
  // AdSense answered a slot's request: an ad (filled) or none (unfilled), once per slot view (`slot`).
  "ad_slot_filled",
  "ad_slot_unfilled",
  // Our own promo in a primary slot where AdSense can't load (Mainland China; `from` = placement).
  "house_promo_click",
  // Augment pages, where most search visitors land: what they reach for.
  "augment_wiki_text_open",
  "augment_wiki_link",
  "augment_internal_link",
  "augment_plan_click",
  // A link to /overlay from another page, tagged with that page (`from`).
  "overlay_promo_click",
  // Site behaviour (docs/operations/site-behavior-loop.md): sent to GA4 and Clarity.
  // How far down a page the reader scrolled, once per page view each; GA4's own
  // enhanced-measurement `scroll` is the 90% mark.
  "scroll_25",
  "scroll_50",
  "scroll_75",
  // A `data-track-section` block stayed on screen for a second (`section`).
  "section_view",
  // A click on a link to another page of the site: `from` and `to` are page
  // templates, `section` the block the link sat in ("none" outside one).
  "internal_link",
  // A language change from the navbar menu or the footer list (`from`, `to`
  // locales; `section` = "nav" or "footer").
  "locale_switch",
  // A click out to one of WASFUN.LOL's own channels (`channel` = an id from
  // src/lib/community/channels.ts, `from` = home | footer).
  "community_click",
] as const;

/**
 * Events GA4 receives. Page views come from the container's own GA4 tag, and the
 * Clarity-only events below are already covered there: `champion_open` and
 * `augment_open` by page_view, `augment_internal_link` and `augment_plan_click`
 * by `internal_link` (to = augment's links, champion-plan with section = "who").
 */
const GA_SKIPPED_EVENTS: ReadonlySet<AnalyticsEvent> = new Set([
  "page_view",
  "champion_open",
  "augment_open",
  "augment_internal_link",
  "augment_plan_click",
]);

/** Events an element opts into with `data-track`; anything else in the attribute is ignored. */
export const CLICK_EVENTS = ["augment_wiki_text_open", "augment_wiki_link", "overlay_promo_click", "community_click", "house_promo_click"] as const;

/** Where an `overlay_promo_click` came from (`data-track-from`). */
export const OVERLAY_PROMO_SOURCES = ["home", "augment", "plan", "tools"] as const;

export function isClickEvent(name: string | undefined): name is (typeof CLICK_EVENTS)[number] {
  return (CLICK_EVENTS as readonly string[]).includes(name ?? "");
}

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];
type AnalyticsProperties = Record<string, string | number>;
type AnalyticsSender = (event: AnalyticsEvent, properties?: AnalyticsProperties) => void;

type ClarityFunction = ((command: string, ...args: unknown[]) => void) & {
  q?: unknown[];
};

declare global {
  interface Window {
    clarity?: ClarityFunction;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const CLARITY_SCRIPT_ID = "clarity-analytics-script";
const GOOGLE_TAG_SCRIPT_ID = "google-tag-manager-script";

/**
 * EEA, UK and Switzerland, where Google Analytics stores no cookies until the
 * visitor allows it (Clarity's own Consent Mode already does the same there).
 */
const ANALYTICS_CONSENT_REGIONS = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO", "GB", "CH",
];

let senderOverride: AnalyticsSender | null = null;

/**
 * Microsoft Clarity project id (owner decision 2026-10-26). Unset or malformed
 * means analytics stays off, so the script never loads before it is configured.
 */
function clarityProjectId(): string | null {
  const id = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
  return id && /^[a-z0-9]{6,20}$/i.test(id) ? id : null;
}

/**
 * The site shows no consent banner, so only an explicit stored "denied" opts a
 * visitor out. In the EEA, the UK and Switzerland, Clarity's own Consent Mode
 * keeps cookies off because the site never sends it a consent signal.
 */
export function analyticsAllowed(): boolean {
  if (typeof window === "undefined" || !clarityProjectId()) return false;
  return !visitorOptedOut();
}

/**
 * Set in a browser the owner opened /admin/vitals in (MarkInternalVisitor), so
 * our own visits stay out of what vitals measures (owner request 2026-11-26).
 */
export const INTERNAL_VISITOR_KEY = "wasfun:internal-visitor";

export function markInternalVisitor(): void {
  try {
    window.localStorage.setItem(INTERNAL_VISITOR_KEY, "1");
  } catch {
    // blocked storage: this browser stays measured
  }
}

/**
 * Neither collector runs for a stored denial, a browser marked as ours, or an
 * automated one: Playwright, Puppeteer and WebDriver set navigator.webdriver,
 * which covers the Mini's scheduled live checks.
 */
function visitorOptedOut(): boolean {
  if (typeof navigator !== "undefined" && navigator.webdriver === true) return true;
  try {
    const storage = window.localStorage;
    return storage.getItem(INTERNAL_VISITOR_KEY) === "1"
      || parseStoredConsent(storage.getItem(CONSENT_STORAGE_KEY)) === "denied";
  } catch {
    return false;
  }
}

/** Google Tag Manager container id; unset or malformed keeps the container off. */
function gtmContainerId(): string | null {
  const id = process.env.NEXT_PUBLIC_GTM_CONTAINER_ID;
  return id && /^GTM-[A-Z0-9]{4,12}$/.test(id) ? id : null;
}

/**
 * Load the Google Tag Manager container once a container id is configured,
 * unless the visitor opted out. The container's GA4 tag sends page views, with
 * history changes from enhanced measurement, so the wrapper's own events are
 * not forwarded to it.
 */
export function enableGoogleAnalytics(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  const id = gtmContainerId();
  if (!id || visitorOptedOut()) return false;
  if (document.getElementById(GOOGLE_TAG_SCRIPT_ID)) return true;

  window.dataLayer = window.dataLayer || [];
  // Google's tags read the arguments object itself, not an array copy of it.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };
  window.gtag("consent", "default", {
    analytics_storage: "denied",
    region: ANALYTICS_CONSENT_REGIONS,
    wait_for_update: 500,
  });
  window.gtag("set", { allow_google_signals: false, allow_ad_personalization_signals: false });
  window.gtag("js", new Date());

  const script = document.createElement("script");
  script.id = GOOGLE_TAG_SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${id}`;
  document.head.appendChild(script);
  return true;
}

const SECTION_RE = /^[a-z][a-z-]{0,30}$/;
const isTemplate = (value: unknown): value is string => typeof value === "string" && PAGE_TEMPLATES.includes(value);
const isLocale = (value: unknown): value is string =>
  typeof value === "string" && (routing.locales as readonly string[]).includes(value);

function normalizeProperties(
  event: AnalyticsEvent,
  properties: Record<string, unknown> | undefined,
): AnalyticsProperties | undefined {
  if (!properties) return undefined;

  if (event === "entity_search") {
    const resultCount = properties.result_count;
    return typeof resultCount === "number" && Number.isFinite(resultCount)
      ? { result_count: Math.max(0, Math.floor(resultCount)) }
      : undefined;
  }

  if (event === "champion_open" || event === "augment_open") {
    const slug = properties.slug;
    return typeof slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(slug)
      ? { slug }
      : undefined;
  }

  if (event === "augment_plan_click") {
    const slug = properties.source_augment;
    return typeof slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(slug) ? { source_augment: slug } : undefined;
  }

  if (event === "augment_internal_link") {
    // only the first path segment ("champions", "tier-list"), never a full URL
    const to = properties.to;
    return typeof to === "string" && /^[a-z][a-z-]{0,30}$/.test(to) ? { to } : undefined;
  }

  if (event === "overlay_cta_click") {
    const installer = properties.installer;
    return installer === "windows" || installer === "mac" ? { installer } : undefined;
  }

  if (event === "overlay_promo_click") {
    const from = properties.from;
    return typeof from === "string" && (OVERLAY_PROMO_SOURCES as readonly string[]).includes(from) ? { from } : undefined;
  }

  if (event === "community_click") {
    const { channel, from } = properties;
    return (COMMUNITY_CHANNEL_IDS as readonly unknown[]).includes(channel) && (COMMUNITY_SOURCES as readonly unknown[]).includes(from)
      ? { channel: channel as string, from: from as string }
      : undefined;
  }

  if (event === "section_view") {
    const section = properties.section;
    return typeof section === "string" && SECTION_RE.test(section) ? { section } : undefined;
  }

  if (event === "internal_link") {
    const { from, to, section } = properties;
    if (!isTemplate(from) || !isTemplate(to)) return undefined;
    return { from, to, section: typeof section === "string" && SECTION_RE.test(section) ? section : "none" };
  }

  if (event === "locale_switch") {
    const { from, to, section } = properties;
    if (!isLocale(from) || !isLocale(to) || (section !== "nav" && section !== "footer")) return undefined;
    return { from, to, section };
  }

  if (event === "house_promo_click") {
    const from = properties.from;
    return typeof from === "string" && /^[a-zA-Z0-9_-]+$/.test(from) ? { from } : undefined;
  }

  if (event === "ad_slot_viewable" || event === "ad_slot_filled" || event === "ad_slot_unfilled") {
    const slot = properties.slot;
    return typeof slot === "string" && /^[a-zA-Z0-9_-]+$/.test(slot) ? { slot } : undefined;
  }

  // page_view and remaining CTA/auth events carry no custom properties, so form data,
  // query text and other user-controlled values never reach Clarity from here.
  return undefined;
}

function ensureClarityLoaded(projectId: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (!window.clarity) {
    const queued = ((...args: unknown[]) => {
      queued.q = queued.q || [];
      queued.q.push(args);
    }) as ClarityFunction;
    queued.q = [];
    window.clarity = queued;
  }

  if (document.getElementById(CLARITY_SCRIPT_ID)) return;

  const script = document.createElement("script");
  script.id = CLARITY_SCRIPT_ID;
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${projectId}`;
  document.head.appendChild(script);
}

/** Load Clarity once a project id is configured, unless the visitor opted out. */
export function enableAnalytics(): boolean {
  const projectId = clarityProjectId();
  if (!projectId || !analyticsAllowed()) return false;
  if (!senderOverride) ensureClarityLoaded(projectId);
  return true;
}

/**
 * True when either collector may run: Clarity or the GTM container is
 * configured and the visitor has not opted out.
 */
export function trackingAllowed(): boolean {
  if (typeof window === "undefined" || (!clarityProjectId() && !gtmContainerId())) return false;
  return !visitorOptedOut();
}

/**
 * Hand an event to GA4 through the shared dataLayer. The container's Google tag
 * picks up `gtag("event", …)` commands (measured 2026-11-24 on production: a
 * `/g/collect` hit with `en=` the event name and `ep.` its parameters). Only
 * the allowlisted, normalized parameters are sent, never free text or URLs.
 */
function sendToGoogleAnalytics(event: AnalyticsEvent, properties: AnalyticsProperties | undefined): boolean {
  if (GA_SKIPPED_EVENTS.has(event) || typeof window === "undefined" || typeof window.gtag !== "function") return false;
  if (!gtmContainerId() || visitorOptedOut()) return false;
  window.gtag("event", event, { ...properties });
  return true;
}

/** Send one of the allowlisted events to GA4 and, as a custom event, to Clarity. */
export function track(event: AnalyticsEvent, properties?: Record<string, unknown>): boolean {
  if (typeof window === "undefined" || visitorOptedOut()) return false;
  const normalizedProperties = normalizeProperties(event, properties);
  const sentToGoogle = sendToGoogleAnalytics(event, normalizedProperties);
  if (!analyticsAllowed()) return sentToGoogle;

  if (senderOverride) {
    if (normalizedProperties) senderOverride(event, normalizedProperties);
    else senderOverride(event);
    return true;
  }

  if (!enableAnalytics() || !window.clarity) return sentToGoogle;
  // Clarity events carry no properties; values become session tags instead.
  for (const [key, value] of Object.entries(normalizedProperties ?? {})) {
    window.clarity("set", key, String(value));
  }
  window.clarity("event", event);
  return true;
}

/** Test-only dependency injection; production code never calls this. */
export function setAnalyticsSenderForTests(sender: AnalyticsSender): void {
  senderOverride = sender;
}

/** Test-only cleanup for the gating unit tests. */
export function resetAnalyticsSenderForTests(): void {
  senderOverride = null;
}
