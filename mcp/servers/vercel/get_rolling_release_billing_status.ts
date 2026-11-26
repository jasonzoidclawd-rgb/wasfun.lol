// Vercel.get_rolling_release_billing_status: Get the Rolling Releases billing status for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetRollingReleaseBillingStatusInput = {
  /** Project ID or project name (URL-encoded) */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getRollingReleaseBillingStatus(input: GetRollingReleaseBillingStatusInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_rolling_release_billing_status", input);
}
