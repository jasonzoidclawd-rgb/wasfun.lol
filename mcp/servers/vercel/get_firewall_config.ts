// Vercel.get_firewall_config: Retrieve a project's firewall configuration for the given configVersion. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetFirewallConfigInput = {
  configVersion: string;
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getFirewallConfig(input: GetFirewallConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_firewall_config", input);
}
