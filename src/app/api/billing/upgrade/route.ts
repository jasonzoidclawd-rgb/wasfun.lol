import { billingProvider } from "@/lib/billing/config";
import { createPaddleDeps } from "@/lib/billing/deps";
import { handlePaddleUpgrade } from "@/lib/billing/paddle-handlers";

export const dynamic = "force-dynamic";

/** Member → VIP on the open subscription. Paddle only (Stripe sells Member alone and is frozen). */
export async function POST(request: Request): Promise<Response> {
  if (billingProvider() !== "paddle") return Response.json({ error: "billing-disabled" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  return handlePaddleUpgrade(request, createPaddleDeps());
}
