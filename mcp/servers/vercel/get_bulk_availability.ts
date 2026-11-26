// Vercel.get_bulk_availability: Check registration availability for up to 50 domains. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetBulkAvailabilityInput = {
  requestBody: {
    /** an array of at most 50 item(s) */
    domains: Array<string>;
  };
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getBulkAvailability(input: GetBulkAvailabilityInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_bulk_availability", input);
}
