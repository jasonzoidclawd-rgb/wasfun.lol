import { handlePortal } from "@/lib/billing/handlers";
import { handlePaddlePortal } from "@/lib/billing/paddle-handlers";
import { createBillingDeps, createPaddleDeps } from "@/lib/billing/deps";
import { billingProvider } from "@/lib/billing/config";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return billingProvider() === "paddle" ? handlePaddlePortal(request, createPaddleDeps()) : handlePortal(request, createBillingDeps());
}
