"use client";

import { CONSENT_STORAGE_KEY, parseStoredConsent } from "@/lib/ads/consent";

export const ANALYTICS_EVENTS = [
  "page_view",
  "entity_search",
  "champion_open",
  "augment_open",
  "overlay_cta_click",
  "signup_start",
  "signup_complete",
  "ad_slot_viewable",
  // Augment pages, where most search visitors land: what they reach for.
  "augment_wiki_text_open",
  "augment_wiki_link",
  "augment_internal_link",
  "augment_plan_click",
  // A link to /overlay from another page, tagged with that page (`from`).
  "overlay_promo_click",
] as const;

/** Events an element opts into with `data-track`; anything else in the attribute is ignored. */
export const CLICK_EVENTS = ["augment_wiki_text_open", "augment_wiki_link", "overlay_promo_click"] as const;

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

function visitorOptedOut(): boolean {
  try {
    return parseStoredConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY)) === "denied";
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

  if (event === "overlay_promo_click") {
    const from = properties.from;
    return typeof from === "string" && (OVERLAY_PROMO_SOURCES as readonly string[]).includes(from) ? { from } : undefined;
  }

  if (event === "ad_slot_viewable") {
    const slot = properties.slot;
    return typeof slot === "string" && /^[a-zA-Z0-9_-]+$/.test(slot) ? { slot } : undefined;
  }

  // page_view and CTA/auth events carry no custom properties, so form data,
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

/** Send one of the allowlisted events as a Clarity custom event. */
export function track(event: AnalyticsEvent, properties?: Record<string, unknown>): boolean {
  if (!analyticsAllowed()) return false;

  const normalizedProperties = normalizeProperties(event, properties);
  if (senderOverride) {
    if (normalizedProperties) senderOverride(event, normalizedProperties);
    else senderOverride(event);
    return true;
  }

  if (!enableAnalytics() || !window.clarity) return false;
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
