import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canViewVitals } from "@/lib/vitals/access";
import { loadInstallGlobe } from "@/lib/vitals/install-globe";

export const dynamic = "force-dynamic";

const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

/**
 * The installs globe on /admin/vitals reads this once a minute: aggregate places and counts only
 * (src/lib/vitals/install-globe.ts). Owner only, like the page; no export token, because nothing
 * outside the page needs it.
 */
export async function GET() {
  const owner = process.env.WASFUN_VITALS_OWNER;
  const { data, error } = await (await createClient()).auth.getUser();
  if (!data.user || error) return NextResponse.json({ error: "sign in with the owner account" }, { status: 401, headers: PRIVATE });
  if (!owner?.trim() || !canViewVitals(data.user, owner)) return NextResponse.json({ error: "not the owner account" }, { status: 403, headers: PRIVATE });
  try {
    return NextResponse.json(await loadInstallGlobe(), { headers: PRIVATE });
  } catch (cause) {
    console.error("[vitals] install globe read failed:", cause instanceof Error ? cause.message : cause);
    return NextResponse.json({ error: "the database did not answer" }, { status: 503, headers: PRIVATE });
  }
}
