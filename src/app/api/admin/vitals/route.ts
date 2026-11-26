import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canViewVitals } from "@/lib/vitals/access";
import { loadVitals } from "@/lib/vitals/server";
import { summarize } from "@/lib/vitals/summary";
import { ownVisitsNote } from "@/app/admin/vitals/copy";

export const dynamic = "force-dynamic";

const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

/** Maps and Sets become plain JSON, so a reader never sees "{}" where the page shows rows. */
function plain(_key: string, value: unknown) {
  if (value instanceof Map) return Array.from(value.values());
  if (value instanceof Set) return Array.from(value);
  return value;
}

/**
 * The numbers /admin/vitals shows, as JSON, for a machine read (Claude's daily
 * check) that gives the same answer as the page: the same loader, the same
 * summary lines, each section with its own source and date range fields.
 * Owner only, like the page.
 */
export async function GET(request: Request) {
  const owner = process.env.WASFUN_VITALS_OWNER;
  const { data, error } = await (await createClient()).auth.getUser();
  if (!data.user || error) return NextResponse.json({ error: "sign in with the owner account" }, { status: 401, headers: PRIVATE });
  if (!owner?.trim() || !canViewVitals(data.user, owner)) return NextResponse.json({ error: "not the owner account" }, { status: 403, headers: PRIVATE });

  const range = new URL(request.url).searchParams.get("range");
  const days = range === "7" ? 7 : range === "90" ? 90 : 30;
  const vitals = await loadVitals(days);
  const summary = summarize({
    demographics: vitals.demographics,
    googleClicks: Array.from(vitals.history?.series.clicks.values() ?? []),
    behavior: vitals.behavior,
  });
  const body = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    range: { days },
    notes: {
      ownVisits: ownVisitsNote,
      units: "GA4 counts are browsers that load Google Analytics; shares carry their own total; a missing reading is null or a status, never 0",
    },
    summary,
    sections: vitals,
  };
  return new NextResponse(JSON.stringify(body, plain), { status: 200, headers: { ...PRIVATE, "Content-Type": "application/json; charset=utf-8" } });
}
