export type AdConsent = "granted" | "denied" | null;

/**
 * Stored analytics choice: "granted" mounts Speed Insights, "denied" also keeps
 * Microsoft Clarity off. No banner records it yet. Ads no longer read it:
 * Google's certified consent message, served with the AdSense tag, asks
 * visitors where Google requires consent (EEA, UK, Switzerland).
 */
export const CONSENT_STORAGE_KEY = "mayhem-ads-consent";

/** Ads render only when the build flag is explicitly "true". */
export function shouldLoadAds(enabledFlag: string | undefined): boolean {
  return enabledFlag === "true";
}

export function parseStoredConsent(value: string | null): AdConsent {
  return value === "granted" || value === "denied" ? value : null;
}
