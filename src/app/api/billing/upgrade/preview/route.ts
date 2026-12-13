import { billingProvider } from "@/lib/billing/config";
import { createPaddleDeps } from "@/lib/billing/deps";
import { handlePaddleUpgrade } from "@/lib/billing/paddle-handlers";

export const dynamic = "force-dynamic";

/** Old deployments charged on any POST to /upgrade. A preview must use its own URL. */
export async function POST(request: Request): Promise<Response> {
  if (billingProvider() !== "paddle") return Response.json({ error: "billing-disabled" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  return handlePaddleUpgrade(request, createPaddleDeps(), "preview");
}
