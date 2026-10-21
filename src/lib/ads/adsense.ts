/**
 * AdSense publisher identity, from NEXT_PUBLIC_ADSENSE_CLIENT ("ca-pub-<digits>").
 * The same id feeds the ad tag, the ownership meta tag Google reads during
 * site review, and /ads.txt. Anything else counts as unset.
 */
export function adsensePublisherId(client: string | undefined): string | null {
  const match = /^ca-(pub-\d{10,20})$/.exec(client?.trim() ?? "");
  return match ? match[1] : null;
}

/** Google's ads.txt line for a publisher (f08c47fec0942fa0 is Google's certification authority id). */
export function adsTxt(publisherId: string): string {
  return `google.com, ${publisherId}, DIRECT, f08c47fec0942fa0\n`;
}

/**
 * The `google-adsense-account` meta tag, so the owner can apply to AdSense and
 * pass site review before any ad loads. Ads themselves stay behind
 * NEXT_PUBLIC_ADS_ENABLED.
 */
export function adsenseAccountMeta(client: string | undefined): Record<string, string> {
  const publisherId = adsensePublisherId(client);
  return publisherId ? { "google-adsense-account": `ca-${publisherId}` } : {};
}
