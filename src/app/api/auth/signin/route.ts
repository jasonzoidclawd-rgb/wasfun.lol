import { canonicalRedirectWithError, safeNextPath } from "@/lib/auth/redirects";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // only /account shows the google_identity_required banner, so land there by default
  const next = safeNextPath(searchParams.get("next") ?? "/account");

  return NextResponse.redirect(canonicalRedirectWithError(next, "google_identity_required"));
}
