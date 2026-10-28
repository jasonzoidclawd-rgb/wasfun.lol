import {
  pickActiveOverlayDownloadEntitlement,
  type EntitlementRow,
} from "../entitlements/core";

export type OverlayPlatform = "windows" | "mac";

export const OVERLAY_PLATFORMS: readonly OverlayPlatform[] = ["windows", "mac"];

export interface OverlayDownloadApiDeps {
  getUser(): Promise<{ id: string } | null>;
  listEntitlements(userId: string): Promise<EntitlementRow[]>;
  artifactUrl(platform: OverlayPlatform): string | null;
  now?(): Date;
}

/** Platforms that have an installer configured: the only ones a page should offer. */
export function availableOverlayPlatforms(
  artifactUrl: OverlayDownloadApiDeps["artifactUrl"],
): OverlayPlatform[] {
  return OVERLAY_PLATFORMS.filter((platform) => !!artifactUrl(platform));
}

/**
 * Where a browser lands when the route refuses: the overlay page, whose
 * "Get the overlay" steps say what is missing (sign in, a tester code) instead
 * of a raw JSON body; programmatic callers still get the JSON.
 */
const REFUSAL_PAGES: Record<number, string> = {
  401: "/overlay#get",
  403: "/overlay#get",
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

  const user = await deps.getUser();
  if (!user) return refuse(request, "unauthenticated", 401);

  let rows: EntitlementRow[];
  try {
    rows = await deps.listEntitlements(user.id);
  } catch {
    return refuse(request, "lookup-failed", 403);
  }

  const verdict = pickActiveOverlayDownloadEntitlement(rows, deps.now?.() ?? new Date());
  if (!verdict.active) return refuse(request, verdict.reason, 403);

  const artifactUrl = deps.artifactUrl(platform);
  if (!artifactUrl) return refuse(request, "download-unavailable", 503);

  return Response.redirect(artifactUrl, 302);
}
