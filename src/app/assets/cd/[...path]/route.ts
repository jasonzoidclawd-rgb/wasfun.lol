/**
 * `/assets/cd/<path>`: CommunityDragon art served by wasfun.lol (see
 * src/lib/assets/asset-src.ts). Order: the build-time mirror
 * (public/assets/icons/manifest.json `urls`), then this server's runtime copy
 * (public/assets/icons/cd/, carried from release to release by deploy.sh with
 * the rest of public/assets/icons), then CommunityDragon with a short timeout.
 * When CommunityDragon fails, it is not asked again for a minute, so a page of
 * missing icons answers 404 at once and each icon falls back to its initials
 * instead of hanging.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CDRAGON_ORIGIN, cdragonPathAllowed } from "@/lib/assets/asset-src";

export const dynamic = "force-dynamic";

const ORIGIN_TIMEOUT_MS = 3_000;
const ORIGIN_BACKOFF_MS = 60_000;
const MANIFEST_TTL_MS = 5 * 60_000;
// A day in browsers, a week at Cloudflare, and stale copies while it refreshes.
const HIT_CACHE = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

const publicDir = () => path.join(process.cwd(), "public");
const mirrorDir = () => path.join(publicDir(), "assets", "icons", "cd");

let manifest: { urls: Record<string, string>; at: number } | null = null;
let originDownUntil = 0;

async function mirrorUrls(): Promise<Record<string, string>> {
  if (manifest && Date.now() - manifest.at < MANIFEST_TTL_MS) return manifest.urls;
  let urls: Record<string, string> = {};
  try {
    const m = JSON.parse(await readFile(path.join(publicDir(), "assets", "icons", "manifest.json"), "utf-8"));
    if (m && typeof m.urls === "object" && m.urls) urls = m.urls;
  } catch {
    // No mirror yet (a fresh checkout): fall through to the runtime cache and the origin.
  }
  manifest = { urls, at: Date.now() };
  return urls;
}

async function readIfPresent(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file);
  } catch {
    return null;
  }
}

function image(body: Buffer, rel: string): Response {
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": TYPES[path.extname(rel).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": HIT_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const miss = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const rel = (await params).path.join("/");
  if (!cdragonPathAllowed(rel)) return miss();

  const local = (await mirrorUrls())[rel];
  if (local && local.startsWith("/assets/icons/")) {
    const body = await readIfPresent(path.join(publicDir(), local));
    if (body) return image(body, rel);
  }

  const cached = path.join(mirrorDir(), rel);
  const body = await readIfPresent(cached);
  if (body) return image(body, rel);

  if (Date.now() < originDownUntil) return miss();
  try {
    const res = await fetch(CDRAGON_ORIGIN + rel, {
      signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
      headers: { "User-Agent": "wasfun.lol (icon cache)" },
    });
    if (res.status >= 500) originDownUntil = Date.now() + ORIGIN_BACKOFF_MS;
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return miss();
    const fresh = Buffer.from(await res.arrayBuffer());
    try {
      await mkdir(path.dirname(cached), { recursive: true });
      await writeFile(cached, fresh);
    } catch {
      // A read-only release still serves the file; it is just asked for again next time.
    }
    return image(fresh, rel);
  } catch {
    originDownUntil = Date.now() + ORIGIN_BACKOFF_MS;
    return miss();
  }
}
