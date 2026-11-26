import { handleCheckout } from "@/lib/billing/handlers";
import { handlePaddleCheckout } from "@/lib/billing/paddle-handlers";
import { createBillingDeps, createPaddleDeps } from "@/lib/billing/deps";
import { billingProvider } from "@/lib/billing/config";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return billingProvider() === "paddle" ? handlePaddleCheckout(request, createPaddleDeps()) : handleCheckout(request, createBillingDeps());
}
