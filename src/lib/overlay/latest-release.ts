/**
 * The wasfun.app version the download buttons hand out, for the overlay page's
 * "current version" line: the latest release's own updater manifest
 * (latest.json, written by .github/workflows/release-overlay.yml), so the line
 * follows every release with nothing to edit by hand. Read at most once an
 * hour (Next's data cache); any failure, or an env var pinning the download to
 * another file, leaves the line out rather than naming the wrong version.
 */
export interface OverlayRelease {
  /** Semver, as in the release tag `overlay-v<version>`. */
  version: string;
  /** When the release was published, ISO 8601. */
  publishedAt: string;
}

const SEMVER = /^\d+\.\d+\.\d+$/;

export function parseLatestRelease(body: unknown): OverlayRelease | null {
  if (typeof body !== "object" || body === null) return null;
  const { version, pub_date: publishedAt } = body as Record<string, unknown>;
  if (typeof version !== "string" || !SEMVER.test(version)) return null;
  if (typeof publishedAt !== "string" || Number.isNaN(Date.parse(publishedAt))) return null;
  return { version, publishedAt };
}

/** Whether an env var sends the download to a file other than the latest release. */
export function downloadPinned(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.MAYHEM_OVERLAY_WINDOWS_URL || !!env.MAYHEM_OVERLAY_MAC_URL;
}

export async function fetchLatestOverlayRelease(
  manifestUrl: string,
  fetcher: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<OverlayRelease | null> {
  if (downloadPinned(env)) return null;
  try {
    const response = await fetcher(manifestUrl, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3000),
    } as RequestInit);
    if (!response.ok) return null;
    return parseLatestRelease(await response.json());
  } catch {
    return null;
  }
}
