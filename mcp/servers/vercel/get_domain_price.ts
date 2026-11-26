// Vercel.get_domain_price: Get price data for a specific domain for a given number of years; defaults to the TLD's minimum term. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDomainPriceInput = {
  /** A valid domain name */
  domain: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** The number of years to get the price for. */
  years?: string;
};

export function getDomainPrice(input: GetDomainPriceInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_domain_price", input);
}
