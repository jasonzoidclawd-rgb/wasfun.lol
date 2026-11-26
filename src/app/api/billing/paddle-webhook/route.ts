import { handlePaddleWebhook } from "@/lib/billing/paddle-handlers";
import { createPaddleDeps } from "@/lib/billing/deps";

export const dynamic = "force-dynamic";

/** Paddle's notification destination (Developer tools → Notifications). 404 until PADDLE_API_KEY and PADDLE_WEBHOOK_SECRET are set. */
export async function POST(request: Request): Promise<Response> {
  return handlePaddleWebhook(request, createPaddleDeps());
}
