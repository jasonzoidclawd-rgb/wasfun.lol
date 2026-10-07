/**
 * The statistics provider as the PUBLIC catalog names it (public/data/meta.json),
 * for shared chrome such as the Footer that every route renders. Reading the
 * internal feeds there would trace data/internal into every route's bundle
 * (scripts/verify_public_bundle_boundary.py). meta.json follows the promoted
 * provider (scripts/champion_catalog_provider.py; stats-provenance.test.ts).
 */
import meta from "../../../public/data/meta.json";
import { describeCatalogSource, type StatsProvider } from "./stats-provider-shared";

export function getCatalogStatsProvider(): StatsProvider {
  return describeCatalogSource((meta as { source?: unknown }).source);
}
