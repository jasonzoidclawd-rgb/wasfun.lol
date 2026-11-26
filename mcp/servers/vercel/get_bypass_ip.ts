// Vercel.get_bypass_ip: Retrieve the system bypass rules configured for the specified project [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetBypassIpInput = {
  /** Filter by domain */
  domain?: string;
  limit?: number;
  /** Used for pagination. */
  offset?: string;
  projectId: string;
  /** Filter by project scoped rules */
  projectScope?: boolean;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Filter by source IP */
  sourceIp?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getBypassIp(input: GetBypassIpInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_bypass_ip", input);
}
