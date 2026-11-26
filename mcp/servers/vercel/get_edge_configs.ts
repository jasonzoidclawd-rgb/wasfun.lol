// Vercel.get_edge_configs: List the Global Config (Edge Config) stores owned by the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigsInput = {
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getEdgeConfigs(input: GetEdgeConfigsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_configs", input);
}
