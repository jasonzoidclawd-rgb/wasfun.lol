/**
 * The statistics provider the site is currently publishing, read from the
 * promoted feeds so every sentence and link that names a source relabels itself
 * when the pipeline switches provider (ARAMKit or ARAMGG promoted, or the
 * arammayhem.com fallback). Pure and client-safe; the file-reading half is stats-provider.ts.
 */

export type StatsProviderId = "aramkit" | "aramhex" | "wasfun" | "aramgg" | "arammayhem" | "unknown";
export type PerChampionAugmentWr = "champion-specific" | "global-copy" | "unknown";

export type StatsProvider = {
  id: StatsProviderId;
  name: string;
  url: string;
  perChampionAugmentWr: PerChampionAugmentWr;
};

type FeedLike = { provenance?: { provider?: unknown } } | null | undefined;
type BuildFeedLike = { semantics?: Record<string, { status?: unknown } | undefined> } | null | undefined;

const ARAMKIT = { name: "ARAMKit", url: "https://aramkit.com" } as const;
// the gap filler while ARAMKit has no release for Riot's patch (scripts/aramhex_contract.py);
// its CC BY-NC licence asks for credit to the repository, so the link goes there
const ARAMHEX = { name: "AramHex", url: "https://github.com/czgreat/aramhex-data" } as const;
// our own deduplicated games, a gap lane before AramHex (scripts/wasfun_stats_contract.py, owner decision 2026-12-11)
const WASFUN = { name: "wasfun.lol", url: "https://wasfun.lol" } as const;
const ARAMGG = { name: "ARAMGG", url: "https://aramgg.com" } as const;
const ARAMMAYHEM = { name: "arammayhem.com", url: "https://arammayhem.com" } as const;

/** Pure: map the two feeds' recorded facts to a descriptor. Never guesses a provider. */
export function describeStatsProvider(augmentFeed: FeedLike, buildFeed: BuildFeedLike): StatsProvider {
  const provider = augmentFeed?.provenance?.provider;
  const status = buildFeed?.semantics?.["augments[].winRate"]?.status;
  const perChampionAugmentWr: PerChampionAugmentWr =
    status === "champion-specific" || status === "global-copy" ? status : "unknown";
  if (provider === "aramkit") return { id: "aramkit", ...ARAMKIT, perChampionAugmentWr };
  if (provider === "aramhex") return { id: "aramhex", ...ARAMHEX, perChampionAugmentWr };
  if (provider === "wasfun") return { id: "wasfun", ...WASFUN, perChampionAugmentWr };
  if (provider === "aramgg") return { id: "aramgg", ...ARAMGG, perChampionAugmentWr };
  if (provider === "arammayhem.com") return { id: "arammayhem", ...ARAMMAYHEM, perChampionAugmentWr };
  // Unrecognised or missing: the legacy name/link keep the pre-switch behaviour, but the id says it is unproven.
  return { id: "unknown", ...ARAMMAYHEM, perChampionAugmentWr };
}

/** `<base>_aramkit`, `<base>_aramhex`, `<base>_wasfun`, `<base>_aramgg` or `<base>_arammayhem`; an unknown provider keeps the legacy copy. */
export function providerMessageKey(base: string, provider: Pick<StatsProvider, "id">): string {
  const suffix =
    provider.id === "aramkit" || provider.id === "aramhex" || provider.id === "wasfun" || provider.id === "aramgg"
      ? provider.id
      : "arammayhem";
  return `${base}_${suffix}`;
}

/** Pure: the provider named by the public catalog's meta.json `source` URL (same descriptor, no build-feed semantics). */
export function describeCatalogSource(source: unknown): StatsProvider {
  const host = typeof source === "string" ? source.replace(/^https?:\/\//, "").replace(/\/.*$/, "") : "";
  const provider =
    host === "aramkit.com"
      ? "aramkit"
      : host === "github.com" && /^https?:\/\/github\.com\/czgreat\/aramhex-data\/?$/.test(String(source))
        ? "aramhex"
        : host === "wasfun.lol"
          ? "wasfun"
          : host === "aramgg.com"
            ? "aramgg"
          : host === "arammayhem.com"
            ? "arammayhem.com"
            : undefined;
  return describeStatsProvider({ provenance: { provider } }, null);
}
