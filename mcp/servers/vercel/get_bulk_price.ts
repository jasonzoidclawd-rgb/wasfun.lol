// Vercel.get_bulk_price: Get price data for up to 50 domains. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetBulkPriceInput = {
  requestBody: {
    /** an array of at most 50 item(s) */
    domains: Array<string>;
    /** The number of years to get the price for. */
    years?: number;
  };
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getBulkPrice(input: GetBulkPriceInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_bulk_price", input);
}
