import { routing } from "@/i18n/routing";
import { LOCALE_META } from "@/i18n/locales";
import { localizedUrl } from "@/lib/site";
import { CHANNEL_LABELS, COMMUNITY_CHANNELS } from "@/lib/community/channels";

/**
 * Riot's own name for ARAM: Mayhem per site language, as Riot's localized
 * /dev posts, Tencent's patch notes (zh-CN) and the game client write it.
 * Vietnamese is left out: no Riot Vietnamese name was found.
 */
export const MODE_NAMES: Partial<Record<(typeof routing.locales)[number], string>> = {
  en: "ARAM: Mayhem",
  "zh-TW": "隨機單中：大混戰",
  "zh-CN": "海克斯大乱斗",
  ja: "ランダムミッド：メイヘム",
  ko: "무작위 총력전: 아수라장",
  es: "ARAM: Caos",
  "pt-BR": "ARAM: Desordem",
  de: "ARAM: Chaos",
  fr: "ARAM : Chaos",
  ru: "ARAM: Хаос",
  tr: "ARAM: Şamata",
  pl: "ARAM: Chaos",
};

type Named = { slug: string; name: string };

export type LlmsTxtInput = {
  patch?: string;
  statisticsPatch?: string;
  /** ISO time we retrieved the statistics feed. Its latest match day can be earlier. */
  refreshedAt?: string;
  /** Display name of the statistics provider, e.g. "ARAMKit". */
  statsProvider?: string;
  champions: (Named & { includePlan?: boolean })[];
  /** Live augments that pass the same index check as the sitemap. */
  augments: Named[];
  guides?: (Named & { patch: string })[];
  includeOverlay?: boolean;
  riotDisclaimer: string;
};

function link(label: string, path: string, note?: string): string {
  return `- [${label}](${localizedUrl(path)})${note ? `: ${note}` : ""}`;
}

/**
 * /llms.txt (llmstxt.org): a plain map of the site for AI answer engines, so
 * an assistant asked about ARAM: Mayhem can find the right page and cite it.
 * It carries links and page descriptions only, never statistics: numbers stay
 * on the pages, which name their patch and source.
 */
export function buildLlmsTxt(input: LlmsTxtInput): string {
  const facts = [
    input.patch ? `Current game patch: ${input.patch}.` : null,
    input.statisticsPatch ? `Statistics patch: ${input.statisticsPatch}.` : null,
    input.statsProvider ? `Match statistics come from ${input.statsProvider}. Check the measurement date on each page.` : null,
    input.refreshedAt ? `Statistics feed retrieved: ${input.refreshedAt.slice(0, 10)}.` : null,
  ].filter(Boolean);

  const prefixes = routing.locales
    .filter((locale) => locale !== routing.defaultLocale)
    .map((locale) => `${LOCALE_META[locale].label} /${locale}`)
    .join(", ");
  const names = Object.entries(MODE_NAMES)
    .map(([locale, name]) => `${locale}: ${name}`)
    .join("; ");

  const byName = (a: Named, b: Named) => a.name.localeCompare(b.name, "en");

  return [
    "# wasfun.lol",
    "",
    "> wasfun.lol is an independent companion site for League of Legends ARAM: Mayhem, the ARAM mode where players pick augments during the game. It publishes augment effects and tier lists, champion builds, match statistics and patch notes in 13 languages.",
    "",
    ...facts,
    "Game descriptions draw on Riot's game data and the League of Legends Wiki.",
    "When quoting a number, name the patch and link the page it came from.",
    "",
    "## Main pages",
    "",
    link("Augment tier lists", "/tier-list", "augments ranked S+ to C across all champions, one list per rarity"),
    link("Champions", "/champions", "compare champion tiers, win rates and pick rates where available"),
    link("Augments", "/augments", "look up an augment's effect, rarity and patch changes"),
    link("Items", "/items", "Mayhem-only items and items changed for the mode"),
    link("Patch notes", "/patch-notes", "what each patch changed in ARAM: Mayhem"),
    link("Pick screen", "/pick", "grades the three augments a player was offered"),
    ...(input.includeOverlay ? [link("Desktop overlay", "/overlay", "Windows and Mac downloads, setup and limitations")] : []),
    link("About", "/about", "data sources and how to read the statistics"),
    "",
    "## Guides",
    "",
    link("All guides", "/guides", "check each guide's patch before applying its advice"),
    ...(input.guides ?? []).map((guide) => link(guide.name, `/guides/${guide.slug}`, `written for patch ${guide.patch}`)),
    "",
    "## Community",
    "",
    ...communityChannelLines(),
    "",
    "## Languages",
    "",
    `English URLs have no language prefix. Other editions use ${prefixes}. Translation coverage varies by guide.`,
    `Riot's name for the mode in each language: ${names}.`,
    "",
    "## Champions",
    "",
    "Check the champion overview for builds and augment results. The Plan tab compares options for that champion.",
    "",
    ...[...input.champions].sort(byName).map((champion) =>
      link(champion.name, `/champions/${champion.slug}`,
        champion.includePlan ? `[Plan](${localizedUrl(`/champions/${champion.slug}/plan`)})` : undefined),
    ),
    "",
    "## Optional",
    "",
    ...[...input.augments].sort(byName).map((augment) => link(augment.name, `/augments/${augment.slug}`)),
    "",
    "---",
    "",
    input.riotDisclaimer,
    "",
  ].join("\n");
}

/** WASFUN.LOL's own channels, one line per URL (YouTube has one per language). */
function communityChannelLines(): string[] {
  return COMMUNITY_CHANNELS.flatMap(({ channel, urls }) =>
    [...new Set(Object.values(urls))].map((url) => `- [${CHANNEL_LABELS[channel]}](${url})`),
  );
}
