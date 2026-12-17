import { countryFromHeaders } from "@/lib/geo/country";
import { fileResponse, updateFilePlatform, type LocalFile } from "./overlay-files";

export type OverlayPlatform = "windows" | "mac";

export const OVERLAY_PLATFORMS: readonly OverlayPlatform[] = ["windows", "mac"];

export type OverlayDownloadKind = "installer" | "update" | "manifest";

export interface OverlayDownloadApiDeps {
  artifactUrl(platform: OverlayPlatform): string | null;
  /** The installer served from wasfun.lol itself (overlay-files.ts), or null to send the visitor to artifactUrl. */
  localInstaller?(platform: OverlayPlatform): Promise<LocalFile | null>;
  /** The updater manifest with wasfun.lol URLs, or null when the site holds none. */
  localManifest?(): Promise<string | null>;
  /** One update file of one release, or null. */
  localReleaseFile?(version: string, name: string): Promise<LocalFile | null>;
  /**
   * Adds one to the day's count for this country (null = unknown), platform
   * and kind (migration 20261217_overlay_download_counts.sql). Best effort: a
   * failure never fails the download.
   */
  countDownload?(country: string | null, platform: OverlayPlatform, kind: OverlayDownloadKind): Promise<void>;
}

async function count(
  request: Request,
  deps: OverlayDownloadApiDeps,
  platform: OverlayPlatform,
  kind: OverlayDownloadKind,
): Promise<void> {
  if (!deps.countDownload) return;
  try {
    await deps.countDownload(countryFromHeaders(request.headers), platform, kind);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error(`downloads: count failed: ${message.slice(0, 80) || "unknown"}`);
  }
}

/** Platforms that have an installer configured: the only ones a page should offer. */
export function availableOverlayPlatforms(
  artifactUrl: OverlayDownloadApiDeps["artifactUrl"],
): OverlayPlatform[] {
  return OVERLAY_PLATFORMS.filter((platform) => !!artifactUrl(platform));
}

/**
 * Where a browser lands when the route refuses: the overlay page, whose
 * "Get the overlay" section says the installer is not available instead of a
 * raw JSON body; programmatic callers still get the JSON.
 */
const REFUSAL_PAGES: Record<number, string> = {
  503: "/overlay#get",
};

function wantsHtml(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("text/html");
}

function refuse(request: Request, error: string, status: number): Response {
  const page = REFUSAL_PAGES[status];
  if (page && wantsHtml(request)) {
    return Response.redirect(new URL(page, request.url), 303);
  }
  return Response.json({ error }, { status });
}

function parsePlatform(request: Request): OverlayPlatform | null {
  const platform = new URL(request.url).searchParams.get("platform");
  if (platform === "windows" || platform === "mac") return platform;
  return null;
}

export async function handleOverlayDownload(
  request: Request,
  deps: OverlayDownloadApiDeps,
): Promise<Response> {
  const platform = parsePlatform(request);
  if (!platform) return refuse(request, "invalid-platform", 400);

  // Anyone may download, signed in or not (owner decision 2026-11-04, "免登入下載",
  // superseding 2026-10-28 "Sign-in only"): the app itself needs no account.

  const local = deps.localInstaller ? await deps.localInstaller(platform).catch(() => null) : null;
  if (local) {
    await count(request, deps, platform, "installer");
    return fileResponse(local, INSTALLER_DOWNLOAD_NAME[platform], "no-store");
  }

  const artifactUrl = deps.artifactUrl(platform);
  if (!artifactUrl) return refuse(request, "download-unavailable", 503);

  await count(request, deps, platform, "installer");
  return Response.redirect(artifactUrl, 302);
}

/** What the browser saves the website's installer as. */
const INSTALLER_DOWNLOAD_NAME: Record<OverlayPlatform, string> = {
  windows: "wasfun.lol_x64-setup.exe",
  mac: "wasfun.lol_aarch64.zip",
};

/**
 * The updater's latest.json with wasfun.lol URLs. 404 when the site holds no
 * release: the overlay then reads the next endpoint (GitHub). `target` is the
 * updater's own {{target}} (windows, darwin), used for the count only.
 */
export async function handleOverlayManifest(request: Request, deps: OverlayDownloadApiDeps): Promise<Response> {
  const manifest = deps.localManifest ? await deps.localManifest().catch(() => null) : null;
  if (!manifest) return Response.json({ error: "no-release" }, { status: 404 });
  const target = new URL(request.url).searchParams.get("target");
  if (target === "windows" || target === "darwin") {
    await count(request, deps, target === "windows" ? "windows" : "mac", "manifest");
  }
  return new Response(manifest, {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** An update file latest.json points at. */
export async function handleOverlayReleaseFile(
  request: Request,
  deps: OverlayDownloadApiDeps,
  version: string,
  name: string,
): Promise<Response> {
  const platform = updateFilePlatform(version, name);
  const file = platform && deps.localReleaseFile ? await deps.localReleaseFile(version, name).catch(() => null) : null;
  if (!platform || !file) return Response.json({ error: "not-found" }, { status: 404 });
  await count(request, deps, platform, "update");
  return fileResponse(file, name, "public, max-age=31536000, immutable");
}
