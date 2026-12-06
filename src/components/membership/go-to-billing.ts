import type { PaddleCheckoutPayload } from "@/lib/billing/paddle-handlers";

/**
 * POST to a billing route and go where it says: a Stripe URL to follow, or
 * (Paddle) a checkout to open over the page. Paddle.js loads here on the
 * click, and on /plans for its price preview; no other page pays for it.
 */
export async function goToStripe(route: "checkout" | "portal", body: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(`/api/billing/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string; paddle?: PaddleCheckoutPayload };
    if (res.ok && data.url) {
      window.location.assign(data.url);
      return null;
    }
    if (res.ok && data.paddle) return await openPaddleCheckout(data.paddle);
    return data.error ?? "error";
  } catch {
    return "network";
  }
}

async function openPaddleCheckout(p: PaddleCheckoutPayload): Promise<string | null> {
  const { initializePaddle } = await import("@paddle/paddle-js");
  const paddle = await initializePaddle({ token: p.token, environment: p.environment });
  if (!paddle) return "paddle-load";
  paddle.Checkout.open({
    items: [{ priceId: p.priceId, quantity: 1 }],
    ...(p.customer ? { customer: p.customer } : {}),
    customData: p.customData,
    settings: { displayMode: "overlay", locale: p.locale, successUrl: p.successUrl },
  });
  return null;
}
