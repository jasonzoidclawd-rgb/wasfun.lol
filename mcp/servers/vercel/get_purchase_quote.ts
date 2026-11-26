// Vercel.get_purchase_quote: Get a read-only domain registration quote for the selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetPurchaseQuoteInput = {
  /** Whether to auto-renew at term end. */
  autoRenew?: boolean;
  /** The domain to register, e.g. */
  domain: string;
  /** The kind of purchase to quote: a domain registration, which buy_domain completes after the user approves the quote. */
  product: "domain";
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Registration term in years. */
  years?: number;
};

export function getPurchaseQuote(input: GetPurchaseQuoteInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_purchase_quote", input);
}
