import manifest from "./headliner-art.json";

/**
 * Riot's own art for a Headliner card: the band poster from the client's Mayhem
 * progression track, or the textures of the band's game-start announcement.
 * Files and their source paths come from scripts/fetch_headliner_art.py; a band
 * without art in the manifest keeps a plain card.
 */
export interface HeadlinerArtLayer {
  src: string;
  width: number;
  height: number;
}

export interface HeadlinerArt {
  kind: "keyart" | "stage";
  art?: HeadlinerArtLayer;
  logo?: HeadlinerArtLayer;
}

const BANDS = (manifest as { bands: Record<string, HeadlinerArt> }).bands;

export function headlinerArt(bandId: string): HeadlinerArt | null {
  const entry = BANDS[bandId];
  return entry && (entry.art || entry.logo) ? entry : null;
}
