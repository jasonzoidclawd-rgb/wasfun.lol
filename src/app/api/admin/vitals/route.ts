import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canViewVitals } from "@/lib/vitals/access";
import { clearVitalsCache, loadVitals } from "@/lib/vitals/server";
import { summarize } from "@/lib/vitals/summary";
import { plain, renderVitalsText, toPlain } from "@/lib/vitals/readable";
import { ownVisitsNote } from "@/app/admin/vitals/copy";

export const dynamic = "force-dynamic";

const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

/**
 * null: no Authorization header (fall through to the owner's sign-in);
 * true/false: a bearer token was sent and does or does not match
 * WASFUN_VITALS_EXPORT_TOKEN. An unset or short server token matches nothing.
 */
function exportToken(request: Request): boolean | null {
  const header = request.headers.get("authorization");
  if (header === null) return null;
  const expected = process.env.WASFUN_VITALS_EXPORT_TOKEN?.trim();
  const sent = header.match(/^Bearer (\S+)$/)?.[1];
  if (!expected || expected.length < 32 || !sent) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(sent), digest(expected));
}

async function authorizeOwner(request: Request): Promise<NextResponse | null> {
  const token = exportToken(request);
  if (token === false) return NextResponse.json({ error: "export token refused" }, { status: 401, headers: PRIVATE });
  if (token === null) {
    const owner = process.env.WASFUN_VITALS_OWNER;
    const { data, error } = await (await createClient()).auth.getUser();
    if (!data.user || error) return NextResponse.json({ error: "sign in with the owner account" }, { status: 401, headers: PRIVATE });
    if (!owner?.trim() || !canViewVitals(data.user, owner)) return NextResponse.json({ error: "not the owner account" }, { status: 403, headers: PRIVATE });
  }
  return null;
}

/**
 * The numbers /admin/vitals shows, as JSON, for a machine read (Claude's daily
 * check) that gives the same answer as the page: the same loader, the same
 * summary lines, each section with its own source and date range fields.
 * Owner only, like the page, or the export token (scripts/export_vitals.py).
 * format=text gives the same numbers as plain text; audience=neon the copy
 * that may go to Gemini (src/lib/vitals/readable.ts).
 */
export async function GET(request: Request) {
  const denied = await authorizeOwner(request);
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const range = params.get("range");
  const days = range === "7" ? 7 : range === "90" ? 90 : 30;
  const fresh = params.get("fresh") === "1";
  const vitals = await loadVitals(days, undefined, { fresh });
  const nowIso = new Date().toISOString();
  const bingStatus = vitals.history?.traffic
    ? (vitals.history.traffic.bing ? "ok" : vitals.history.traffic.bingStatus)
    : undefined;
  const summary = summarize({
    demographics: vitals.demographics,
    googleClicks: Array.from(vitals.history?.series.clicks.values() ?? []),
    behavior: vitals.behavior,
    health: {
      now: nowIso,
      degradedLanes: vitals.pipeline?.degraded_lanes,
      driftedCount: vitals.contentDrift?.driftedCount,
      bingStatus,
      livePatch: vitals.pipeline?.structural.patch ?? null,
      statsPatch: vitals.pipeline?.statistics?.patch ?? null,
    },
  });
  const body = {
    schema: 1,
    generatedAt: nowIso,
    range: { days },
    notes: {
      ownVisits: ownVisitsNote,
      units: "GA4 counts are browsers that load Google Analytics; shares carry their own total; a missing reading is null or a status, never 0",
    },
    summary,
    sections: vitals,
  };
  if (params.get("format") === "text") {
    const audience = params.get("audience") === "neon" ? "neon" : "claude";
    return new NextResponse(renderVitalsText(toPlain(body), audience), {
      status: 200, headers: { ...PRIVATE, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new NextResponse(JSON.stringify(body, plain), { status: 200, headers: { ...PRIVATE, "Content-Type": "application/json; charset=utf-8" } });
}

/** Clears cached historical GA4/channels/revenue snapshots when the owner clicks "Refresh now". */
export async function POST(request: Request) {
  const denied = await authorizeOwner(request);
  if (denied) return denied;
  clearVitalsCache();
  return NextResponse.json({ ok: true }, { status: 200, headers: PRIVATE });
}
