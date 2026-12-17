import { requireActiveEntitlement } from "@/lib/entitlements/server";
import { countryFromHeaders } from "@/lib/geo/country";
import { planFromEntitlement } from "@/lib/plans/plan";

/**
 * The visitor's plan and country, for client-side decisions on static pages
 * (members see no ads; markets get their own ads and payment rails). Never
 * cached. When the membership lookup itself fails the plan is unknown (null),
 * not free: an unknown plan shows no ads and unlocks nothing, so a member
 * never sees an ad because a lookup failed.
 */
export async function GET(request?: Request): Promise<Response> {
  let plan: "free" | "member" | "vip" | null;
  // Signed in at all (member or not): signing in raises the free daily plans.
  let signedIn = false;
  const country = request ? countryFromHeaders(request.headers) : null;
  try {
    const result = await requireActiveEntitlement();
    if (result.ok) plan = planFromEntitlement(result.entitlement.kind);
    else plan = result.reason === "lookup-failed" ? null : "free";
    signedIn = result.ok || result.reason !== "unauthenticated";
  } catch {
    plan = null;
  }
  return Response.json(
    { plan, signedIn, country },
    { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } },
  );
}
