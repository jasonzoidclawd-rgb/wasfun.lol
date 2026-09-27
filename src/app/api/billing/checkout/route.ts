import { handleCheckout } from "@/lib/billing/handlers";
import { createBillingDeps } from "@/lib/billing/deps";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleCheckout(request, createBillingDeps());
}
