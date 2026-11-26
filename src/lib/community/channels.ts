/**
 * WASFUN.LOL's own community and video channels, linked from the footer and
 * the home page and listed as the Organization's sameAs. Each URL here was
 * opened before it was added (2026-11-26: the Discord invite answers as a
 * permanent invite to the WASFUN.LOL server; both YouTube handles and the
 * Instagram handle load their profile; 2026-11-26 22:50Z: x.com/wasfun_lol
 * loads the WASFUN.LOL profile, @wasfunlol on X belongs to someone else).
 * Link by handle, never by display name: a display name can change. A channel
 * joins the list only once its account exists, its URL opens and its handle
 * is final: TikTok's handle is still due to change.
 */
export const COMMUNITY_CHANNELS = [
  { channel: "discord", urls: { default: "https://discord.gg/aW7hDuS264" } },
  // Chinese readers get the Mandarin channel; every other language the English one.
  {
    channel: "youtube",
    urls: {
      default: "https://www.youtube.com/@wasfunlol_en",
      "zh-TW": "https://www.youtube.com/@wasfunlol",
      "zh-CN": "https://www.youtube.com/@wasfunlol",
    },
  },
  { channel: "instagram", urls: { default: "https://www.instagram.com/wasfun.lol/" } },
  { channel: "x", urls: { default: "https://x.com/wasfun_lol" } },
] as const satisfies readonly { channel: string; urls: { default: string } & Record<string, string> }[];

export type CommunityChannel = (typeof COMMUNITY_CHANNELS)[number]["channel"];
export const COMMUNITY_CHANNEL_IDS = COMMUNITY_CHANNELS.map((c) => c.channel) as readonly CommunityChannel[];

/** Channel names are brands: the same word in every language. */
export const CHANNEL_LABELS: Record<CommunityChannel, string> = { discord: "Discord", youtube: "YouTube", instagram: "Instagram", x: "X" };

/** Where a `community_click` came from (`data-track-from`). */
export const COMMUNITY_SOURCES = ["home", "footer"] as const;

export type CommunityLink = { channel: CommunityChannel; href: string; host: string };

/** The channels a visitor reading `locale` is sent to, in display order. */
export function communityLinks(locale: string): CommunityLink[] {
  return COMMUNITY_CHANNELS.map(({ channel, urls }) => {
    const href = (urls as Record<string, string>)[locale] ?? urls.default;
    return { channel, href, host: new URL(href).hostname.replace(/^www\./, "") };
  });
}

/** Every channel URL in every language, for the Organization's sameAs. */
export function communityProfiles(): string[] {
  return [...new Set(COMMUNITY_CHANNELS.flatMap(({ urls }) => Object.values(urls)))];
}
