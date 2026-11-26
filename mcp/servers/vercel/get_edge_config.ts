// Vercel.get_edge_config: Get the metadata of one Global Config (Edge Config) store by edgeConfigId. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigInput = {
  edgeConfigId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getEdgeConfig(input: GetEdgeConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_config", input);
}
