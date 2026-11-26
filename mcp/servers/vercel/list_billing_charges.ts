// Vercel.list_billing_charges: Retrieve a Vercel team's billing charges (FOCUS v1.3) between from (inclusive) and to (exclusive), at 1-day granularity for up to 1 year. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListBillingChargesInput = {
  /** Inclusive start of the date range as an ISO 8601 date-time string in UTC. */
  from: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Exclusive end of the date range as an ISO 8601 date-time string in UTC. */
  to: string;
};

export function listBillingCharges(input: ListBillingChargesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_billing_charges", input);
}
