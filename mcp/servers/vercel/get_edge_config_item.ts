// Vercel.get_edge_config_item: Use this when reading one known key from a Global Config (Edge Config) store. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigItemInput = {
  edgeConfigId: string;
  edgeConfigItemKey: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getEdgeConfigItem(input: GetEdgeConfigItemInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_config_item", input);
}
