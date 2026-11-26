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
  /** ISO time of the last public data refresh (meta.json scraped_at). */
  refreshedAt?: string;
  /** Display name of the statistics provider, e.g. "ARAMKit". */
  statsProvider?: string;
  champions: Named[];
  /** Augments currently in the game. */
  augments: Named[];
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
    input.statsProvider ? `Match statistics come from ${input.statsProvider}; champion, item and augment text comes from Riot's game data.` : null,
    input.refreshedAt ? `Data last refreshed: ${input.refreshedAt.slice(0, 10)}.` : null,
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
    "> wasfun.lol is an independent companion site for League of Legends ARAM: Mayhem, the ARAM mode where players pick augments during the game. It publishes augment tier lists, each champion's own augment win rates at each pick, item builds and patch notes, in 13 languages.",
    "",
    ...facts,
    "When quoting a number, name the patch and link the page it came from.",
    "",
    "## Main pages",
    "",
    link("Augment tier lists", "/tier-list", "augments ranked S+ to C across all champions, one list per rarity"),
    link("Champions", "/champions", "every champion with its tier, win rate and pick rate"),
    link("Augments", "/augments", "every augment with its effect, rarity and patch changes"),
    link("Items", "/items", "Mayhem-only items and items changed for the mode"),
    link("Patch notes", "/patch-notes", "what each patch changed in ARAM: Mayhem"),
    link("Pick screen", "/pick", "grades the three augments a player was offered"),
    link("About", "/about"),
    "",
    "## Community",
    "",
    ...communityChannelLines(),
    "",
    "## Languages",
    "",
    `Every page exists in 13 languages. English has no prefix; the others add one: ${prefixes}.`,
    `Riot's name for the mode in each language: ${names}.`,
    "",
    "## Champions",
    "",
    "Each champion page lists its augments, boots and builds; its plan page lists every augment with that champion's own win rate and pick rate, overall and at each pick.",
    "",
    ...[...input.champions].sort(byName).map((champion) =>
      link(champion.name, `/champions/${champion.slug}`, `plan: ${localizedUrl(`/champions/${champion.slug}/plan`)}`),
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
