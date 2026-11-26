// Vercel.get_active_attack_status: Retrieve active firewall attack data for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetActiveAttackStatusInput = {
  projectId: string;
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId: string;
};

export function getActiveAttackStatus(input: GetActiveAttackStatusInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_active_attack_status", input);
}
