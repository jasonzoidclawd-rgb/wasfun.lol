import { readHeadlinersFile } from "@/lib/data/read-public-file";

/**
 * Mayhem Headliners (26.21+): one band per game changes one rule. Reference
 * only: every field is Riot's own client text (scripts/build_headliners.py),
 * nothing here changes a grade or a ranking (owner decision "Reference now").
 */
export type LocalizedText = Partial<Record<string, string>>;

export interface HeadlinerBand {
  id: string;
  title: LocalizedText;
  rule: LocalizedText;
  details: LocalizedText;
  track?: number;
  trackRewards: LocalizedText[];
}

export interface HeadlinersFile {
  channel: "latest" | "pbe";
  fetchedAt: string;
  intro?: LocalizedText;
  bands: HeadlinerBand[];
}

/** A band as one locale reads it. */
export interface LocalizedHeadliner {
  id: string;
  title: string;
  rule: string;
  details: string;
  trackRewards: string[];
}

export function headlinerText(text: LocalizedText | undefined, locale: string): string {
  return text?.[locale] || text?.en || "";
}

export function localizeHeadliners(file: HeadlinersFile, locale: string): LocalizedHeadliner[] {
  return file.bands
    .map((band) => ({
      id: band.id,
      title: headlinerText(band.title, locale),
      rule: headlinerText(band.rule, locale),
      details: headlinerText(band.details, locale),
      trackRewards: band.trackRewards.map((reward) => headlinerText(reward, locale)).filter(Boolean),
    }))
    .filter((band) => band.title && band.rule);
}

export async function loadHeadliners(): Promise<HeadlinersFile | null> {
  try {
    const file = await readHeadlinersFile<HeadlinersFile>();
    return Array.isArray(file.bands) && file.bands.length ? file : null;
  } catch {
    return null;
  }
}
