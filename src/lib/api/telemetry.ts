import { countryFromHeaders, placeFromHeaders, type DevicePlace } from "@/lib/geo/country";
import { randomUUID } from "node:crypto";
import { parseBatch } from "../telemetry/validate";
import { gameIdKey, storedGameHash } from "../telemetry/game-id";
import { toMemberGameRows, type MemberGameRow } from "../member-games/rows";
import { attemptsLimited, checkRateLimit, clientAddress } from "./rate-limit";
import { readJsonWithLimit, readTextWithLimit } from "./request-body";

export interface TelemetryDeps {
  /**
   * Resolve a device bearer token to its device and owner, or null when the
   * token is unknown or revoked; "lookup-failed" when the store could not be
   * asked (an outage is not an invalid token). An anonymous overlay install
   * has no owner (userId null).
   */
  resolveDeviceToken(token: string): Promise<{ deviceId: string; userId: string | null } | "lookup-failed" | null>;
  /**
   * Mint an anonymous device for an overlay install that opted in to sharing
   * games; returns the bearer token, whose hash alone is stored.
   */
  registerDevice(input: {
    platform: "windows" | "macos";
    overlayVersion: string;
    consentVersion: number;
    /**
     * Where the install registered from, as Cloudflare places the connection
     * (same fields as recordDeviceSeen; null when unknown, no IP). Without it
     * an install that never uploads a game, such as a China-server client the
     * overlay could not find, has no country at all.
     */
    country: string | null;
    place: DevicePlace | null;
  }): Promise<{ deviceToken: string }>;
  /**
   * Stamp the device as seen now, and store its app version when the upload
   * named one. Registration is the only other place the version is written,
   * so without this it only says what the install first opted in with. Best
   * effort: a failure never fails an upload. country is the two-letter code
   * Cloudflare puts on the request (CF-IPCountry), null when it does not know;
   * no IP address is stored. place is the region, city and position rounded
   * to about 10 km that Cloudflare gives for the same connection.
   */
  recordDeviceSeen?(deviceId: string, overlayVersion: string | null, country: string | null, place: DevicePlace | null): Promise<void>;
  /** Games this device had accepted in the last 24 hours. */
  gamesInLastDay(deviceId: string): Promise<number>;
  /** The secret game ids are stored under (game-id.ts); null when unset. Defaults to the environment. */
  gameIdKey?(): string | null;
  /** Game hashes already ingested (for idempotent dedupe). */
  knownGameHashes(gameHashes: string[]): Promise<Set<string>>;
  /** Persist the compressed safe batch to object storage (R2). */
  putBatch(key: string, body: ArrayBuffer | string): Promise<void>;
  /** Record batch metadata + accepted game hashes in Supabase. */
  recordBatch(meta: {
    deviceId: string;
    userId: string | null;
    r2Key: string;
    gameHashes: string[];
  }): Promise<void>;
  /**
   * Keep a linked member's own games in their collection (member_games). A
   * row already there is left as it is. Throws when the database refuses.
   */
  saveMemberGames?(rows: MemberGameRow[]): Promise<void>;
  createDeviceCode(platform: string): Promise<{ code: string; expiresInSeconds: number }>;
  /**
   * Approve a device code for the signed-in user; null if the code is
   * unknown. Never returns the minted device token — the browser must not
   * hold a persistent device credential. The desktop process retrieves the
   * token itself via exchangeDeviceCode.
   */
  linkDevice(code: string, userId: string, label: string | null): Promise<{ approved: true } | null>;
  /**
   * Desktop-side poll: exchange an approved code for the device token minted
   * by linkDevice. Null when the code is unknown or expired; "pending" while
   * still awaiting browser approval; "issued" delivers the token exactly once.
   */
  exchangeDeviceCode(
    code: string,
  ): Promise<{ status: "pending" } | { status: "issued"; deviceToken: string } | null>;
  getUserId(): Promise<string | null>;
}

const MAX_BODY_BYTES = 5_000_000;
/**
 * Games one device may add per day: the overlay's own games, the teammates'
 * games its champion select table reads and the wide lane's games
 * (collector.rs DAILY_EXPORT_LIMIT 40 + TEAMMATE_DAILY_LIMIT 160, owner
 * decision 2026-11-07, + WIDE_DAILY_LIMIT 800, owner decision 2026-11-18).
 * A linked TW crawler on an alt sends more, so only anonymous devices are
 * held to it.
 */
export const ANONYMOUS_DAILY_GAMES = 1000;

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

// Both device routes are open (an install has no account yet) and each call
// writes a row, so they are bounded per address and, per instance, overall.
const DEVICE_CODE_LIMIT = { limit: 10, windowMs: 10 * 60_000 };
const DEVICE_REGISTER_LIMIT = { limit: 5, windowMs: 60 * 60_000 };
const DEVICE_GLOBAL_LIMIT = { limit: 300, windowMs: 60 * 60_000 };

function deviceRateLimited(request: Request, route: string, perAddress: { limit: number; windowMs: number }, now?: number): Response | null {
  const own = checkRateLimit(`device-${route}:${clientAddress(request)}`, { ...perAddress, now });
  const all = own.allowed ? checkRateLimit(`device-${route}:*`, { ...DEVICE_GLOBAL_LIMIT, now }) : own;
  if (all.allowed) return null;
  return Response.json(
    { error: "rate-limited" },
    { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(all.retryAfterSeconds) } },
  );
}

/**
 * Codes are issued as XXXX-XXXX (telemetry-deps.ts shortCode) and stored by
 * hash, so "k7qm2rtw", "K7QM 2RTW" and "K7QM-2RTW" must all hash the same.
 */
export function normalizeDeviceCode(raw: string): string {
  const bare = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return bare.length === 8 ? `${bare.slice(0, 4)}-${bare.slice(4)}` : raw.trim();
}

export async function handleDeviceCode(request: Request, deps: TelemetryDeps): Promise<Response> {
  const limited = deviceRateLimited(request, "code", DEVICE_CODE_LIMIT);
  if (limited) return limited;
  const read = await readJsonWithLimit(request);
  if (!read.ok) return json({ error: read.error }, read.status);
  const body = read.value;
  const platform = (body as Record<string, unknown>)?.platform;
  if (platform !== "windows" && platform !== "macos") {
    return json({ error: "platform must be windows|macos" }, 400);
  }
  const result = await deps.createDeviceCode(platform);
  return json(result, 200);
}

/**
 * An overlay install that opted in to sharing games asks for its anonymous
 * upload key. No sign-in: the key identifies the install, never a person.
 */
export async function handleDeviceRegister(request: Request, deps: TelemetryDeps): Promise<Response> {
  const limited = deviceRateLimited(request, "register", DEVICE_REGISTER_LIMIT);
  if (limited) return limited;
  const read = await readJsonWithLimit(request);
  if (!read.ok) return json({ error: read.error }, read.status);
  const body = read.value;
  const { platform, overlayVersion, consentVersion } = (body ?? {}) as Record<string, unknown>;
  if (platform !== "windows" && platform !== "macos") {
    return json({ error: "platform must be windows|macos" }, 400);
  }
  if (typeof overlayVersion !== "string" || !/^[0-9A-Za-z.+-]{1,32}$/.test(overlayVersion)) {
    return json({ error: "overlayVersion is required" }, 400);
  }
  if (typeof consentVersion !== "number" || !Number.isInteger(consentVersion) || consentVersion < 1) {
    return json({ error: "consentVersion is required" }, 400);
  }
  const { deviceToken } = await deps.registerDevice({
    platform,
    overlayVersion,
    consentVersion,
    country: countryFromHeaders(request.headers),
    place: placeFromHeaders(request.headers),
  });
  return json({ deviceToken }, 200);
}

export async function handleDeviceLink(request: Request, deps: TelemetryDeps): Promise<Response> {
  const userId = await deps.getUserId();
  if (!userId) return json({ error: "unauthenticated" }, 401);
  const limited = attemptsLimited(`device-link:${userId}`);
  if (limited) return limited;

  const read = await readJsonWithLimit(request);
  if (!read.ok) return json({ error: read.error }, read.status);
  const body = read.value;
  const { code, label } = (body ?? {}) as Record<string, unknown>;
  if (typeof code !== "string" || code.length < 4) {
    return json({ error: "code is required" }, 400);
  }
  const linked = await deps.linkDevice(normalizeDeviceCode(code), userId, typeof label === "string" ? label : null);
  if (!linked) return json({ error: "invalid or expired code" }, 400);
  return json({ approved: true }, 200);
}

// The desktop polls this while the browser approves, so its budget is wide enough
// for a poll every five seconds over a code's life; guessing 8 characters still gets nowhere.
const DEVICE_EXCHANGE_LIMIT = { limit: 120, windowMs: 10 * 60_000 };

export async function handleDeviceExchange(request: Request, deps: TelemetryDeps): Promise<Response> {
  const limited = attemptsLimited(`device-token:${clientAddress(request)}`, DEVICE_EXCHANGE_LIMIT);
  if (limited) return limited;
  const read = await readJsonWithLimit(request);
  if (!read.ok) return json({ error: read.error }, read.status);
  const body = read.value;
  const { code } = (body ?? {}) as Record<string, unknown>;
  if (typeof code !== "string" || code.length < 4) {
    return json({ error: "code is required" }, 400);
  }
  const result = await deps.exchangeDeviceCode(normalizeDeviceCode(code));
  if (!result) return json({ error: "invalid or expired code" }, 400);
  if (result.status === "pending") return json({ status: "pending" }, 202);
  return json({ deviceToken: result.deviceToken }, 200);
}

// The overlay sends {schemaVersion: 1, matches: [...]}; older callers send
// the bare array. Anything else falls through to parseBatch's array check.
function unwrapEnvelope(raw: unknown): unknown {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const envelope = raw as Record<string, unknown>;
    if (envelope.schemaVersion === 1 && Array.isArray(envelope.matches)) return envelope.matches;
  }
  return raw;
}

let warnedUnkeyed = false;

// The overlay states its app version in its own header. The User-Agent cannot
// do it: it is built from Cargo.toml's package version, which stays 0.3.0 (only
// tauri.conf.json carries the release version). Same shape as the register check.
const OVERLAY_VERSION_HEADER = "x-wasfun-overlay-version";
const OVERLAY_VERSION = /^[0-9A-Za-z.+-]{1,32}$/;

async function refreshDeviceSeen(request: Request, deviceId: string, deps: TelemetryDeps): Promise<void> {
  if (!deps.recordDeviceSeen) return;
  const header = request.headers.get(OVERLAY_VERSION_HEADER) ?? "";
  const version = OVERLAY_VERSION.test(header) ? header : null;
  try {
    await deps.recordDeviceSeen(deviceId, version, countryFromHeaders(request.headers), placeFromHeaders(request.headers));
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error(`telemetry: device seen write failed: ${message.slice(0, 80) || "unknown"}`);
  }
}

export async function handleTelemetryUpload(request: Request, deps: TelemetryDeps): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const device = token ? await deps.resolveDeviceToken(token) : null;
  if (device === "lookup-failed") {
    return Response.json({ error: "lookup-failed" }, { status: 503, headers: { "Retry-After": "60" } });
  }
  if (!device) return json({ error: "unauthenticated device" }, 401);
  await refreshDeviceSeen(request, device.deviceId, deps);

  const body = await readTextWithLimit(request, MAX_BODY_BYTES, { gzip: true });
  if (!body.ok) return json({ error: body.error }, body.status);

  let raw: unknown;
  try {
    raw = JSON.parse(body.value);
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }

  const parsed = parseBatch(unwrapEnvelope(raw));
  if (!parsed.ok) {
    // Identity leakage is a hard 422 (the collector should never send it).
    const status = parsed.error === "identity field present" ? 422 : 400;
    return json({ error: parsed.error }, status);
  }

  // Re-key before anything is looked up or stored (game-id.ts).
  const key = deps.gameIdKey ? deps.gameIdKey() : gameIdKey();
  if (key) {
    parsed.matches = parsed.matches.map((match) => ({ ...match, gameHash: storedGameHash(match.gameHash, key) }));
  } else if (!warnedUnkeyed) {
    warnedUnkeyed = true;
    console.warn("telemetry: TELEMETRY_GAME_ID_KEY is not set; game ids are stored as the client's unkeyed digest");
  }

  // A linked member's own games go to their collection before the dedupe:
  // a game another install uploaded first is still this member's game. It is
  // written first and is idempotent, so a failure here leaves nothing behind
  // and the overlay's retry sends the same games again.
  if (device.userId !== null && deps.saveMemberGames) {
    const own = toMemberGameRows(parsed.matches, device.userId);
    if (own.length > 0) {
      try {
        await deps.saveMemberGames(own);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        console.error(`telemetry: member games write failed: ${message.slice(0, 80) || "unknown"}`);
        return Response.json({ error: "storage-unavailable" }, { status: 503, headers: { "Retry-After": "3600" } });
      }
    }
  }

  const incomingHashes = parsed.matches.map((match) => match.gameHash);
  let fresh: typeof parsed.matches;
  try {
    const seen = await deps.knownGameHashes(incomingHashes);
    fresh = parsed.matches.filter((match) => !seen.has(match.gameHash));
    if (fresh.length > 0 && device.userId === null) {
      const today = await deps.gamesInLastDay(device.deviceId);
      if (today + fresh.length > ANONYMOUS_DAILY_GAMES) {
        return json({ error: "daily game limit reached" }, 429);
      }
    }
  } catch (error) {
    // Dedupe or the daily cap could not be checked: the overlay keeps the batch.
    const message = error instanceof Error ? error.message : "";
    console.error(`telemetry: lookup failed: ${message.slice(0, 80) || "unknown"}`);
    return Response.json({ error: "storage-unavailable" }, { status: 503, headers: { "Retry-After": "3600" } });
  }
  const duplicates = parsed.matches.length - fresh.length;

  if (fresh.length > 0) {
    // Keyed by device, so one install's uploads can be found and removed.
    // Server-made text only: nothing the client sent can steer the object path.
    const r2Key = `batches/${device.deviceId}/${Date.now()}-${randomUUID()}.json`;
    try {
      await deps.putBatch(r2Key, JSON.stringify(fresh));
    } catch (error) {
      // The store refused or is down: the overlay keeps the batch and retries later.
      const message = error instanceof Error ? error.message : "";
      const status = /^R2 put failed: (\d{3})/.exec(message)?.[1];
      console.error(`telemetry: object store put failed: ${status ?? (message.slice(0, 80) || "unknown")}`);
      return Response.json({ error: "storage-unavailable" }, { status: 503, headers: { "Retry-After": "3600" } });
    }
    try {
      await deps.recordBatch({
        deviceId: device.deviceId,
        userId: device.userId,
        r2Key,
        gameHashes: fresh.map((match) => match.gameHash),
      });
    } catch (error) {
      // Stored but not findable: the overlay keeps the batch and sends it again.
      // A receipt-less R2 object is never read; a resent batch whose earlier
      // receipt did save is harmless: the match store skips known game hashes.
      const message = error instanceof Error ? error.message : "";
      console.error(`telemetry: receipt write failed: ${message.slice(0, 80) || "unknown"}`);
      return Response.json({ error: "storage-unavailable" }, { status: 503, headers: { "Retry-After": "3600" } });
    }
  }

  return json({ accepted: fresh.length, duplicates }, 200);
}
