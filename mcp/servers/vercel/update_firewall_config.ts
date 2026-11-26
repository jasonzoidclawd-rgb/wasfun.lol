// Vercel.update_firewall_config: Apply one firewall configuration change to a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateFirewallConfigInput = unknown;

export function updateFirewallConfig(input: UpdateFirewallConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_firewall_config", input);
}
