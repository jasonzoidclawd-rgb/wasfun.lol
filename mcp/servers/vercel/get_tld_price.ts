// Vercel.get_tld_price: Get base price data for a TLD for a given number of years; defaults to the TLD's minimum term. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetTldPriceInput = {
  /** Team ID to use for this operation. */
  teamId?: string;
  /** A valid TLD name */
  tld: string;
  /** The number of years to get the price for. */
  years?: string;
};

export function getTldPrice(input: GetTldPriceInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_tld_price", input);
}
