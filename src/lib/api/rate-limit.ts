// Per-user fixed-window rate limiter. In-process only: on serverless this
// bounds each warm instance rather than the global rate, which is acceptable
// for a $0 v1 — the entitlement gate in front of it is the real barrier.

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastSweepAt = 0;

// Evict expired buckets so keys that are never seen again don't accumulate for
// the life of a warm instance. Bounded: sweeps at most once per windowMs.
function sweepExpired(now: number, windowMs: number): void {
  if (now - lastSweepAt < windowMs) return;
  lastSweepAt = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  now?: number;
}

export interface RateLimitVerdict {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  { limit, windowMs, now = Date.now() }: RateLimitOptions,
): RateLimitVerdict {
  sweepExpired(now, windowMs);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (bucket.count < limit) {
    bucket.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
}

export function resetRateLimits(): void {
  buckets.clear();
  lastSweepAt = 0;
}

/** Guessing budget for the routes that take a secret code: about ten tries per ten minutes. */
export const ATTEMPT_LIMIT = { limit: 10, windowMs: 10 * 60_000 };

/** A 429 when `key` has used up its attempts, else null. */
export function attemptsLimited(key: string, options: RateLimitOptions = ATTEMPT_LIMIT): Response | null {
  const verdict = checkRateLimit(key, options);
  if (verdict.allowed) return null;
  return Response.json(
    { error: "rate-limited" },
    { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(verdict.retryAfterSeconds) } },
  );
}

/** The eight 16-bit groups of an IPv6 address, or null when `text` is not one. */
function parseIpv6(text: string): number[] | null {
  if (!text.includes(":")) return null;
  // A dotted IPv4 tail stands for the last two groups.
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  const octets = v4 ? v4.slice(1).map(Number) : [];
  if (octets.some((octet) => octet > 255)) return null;
  const body = v4 ? `${text.slice(0, v4.index)}0:0` : text;
  const halves = body.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] === "" ? [] : halves[0].split(":");
  const rest = halves.length === 2 && halves[1] !== "" ? halves[1].split(":") : [];
  if (halves.length === 1 ? head.length !== 8 : head.length + rest.length > 7) return null;
  const groups = halves.length === 1 ? head : [...head, ...Array<string>(8 - head.length - rest.length).fill("0"), ...rest];
  const numbers = groups.map((group) => (/^[0-9a-f]{1,4}$/i.test(group) ? parseInt(group, 16) : NaN));
  if (numbers.some(Number.isNaN)) return null;
  if (v4) {
    numbers[6] = (octets[0] << 8) | octets[1];
    numbers[7] = (octets[2] << 8) | octets[3];
  }
  return numbers;
}

/**
 * IPv4 is kept as is. An IPv6 client owns at least its /64, so keying on the
 * whole address lets it step through that range past every limit: a v6 address
 * keys on its /64, and an IPv4-mapped one (::ffff:a.b.c.d) is that IPv4 address.
 */
function limiterKey(address: string): string {
  const groups = parseIpv6(address);
  if (!groups) return address;
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join(".");
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(":")}::/64`;
}

/**
 * The caller's address for a rate-limit key (an IPv6 caller as its /64). Vercel sets x-vercel-forwarded-for
 * and x-real-ip itself; the first x-forwarded-for entry is whatever the client
 * sent when a proxy passes the header through, so it is the last resort.
 *
 * A self-hosted server names the one header its proxy sets in
 * WASFUN_CLIENT_IP_HEADER (Cloudflare Tunnel: cf-connecting-ip, see
 * deploy/oracle/). Only that header is read there, because a client can send
 * the Vercel headers through Cloudflare unchanged.
 */
export function clientAddress(request: Request): string {
  const header = (name: string) => request.headers.get(name)?.split(",")[0]?.trim();
  const trusted = process.env.WASFUN_CLIENT_IP_HEADER?.trim();
  const address = trusted
    ? header(trusted)
    : header("x-vercel-forwarded-for") || header("x-real-ip") || header("x-forwarded-for");
  return address ? limiterKey(address) : "unknown";
}
