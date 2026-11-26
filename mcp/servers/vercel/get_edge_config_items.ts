// Vercel.get_edge_config_items: Use this when reading all key-value items in a Global Config (Edge Config) store identified by edgeConfigId. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigItemsInput = {
  edgeConfigId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getEdgeConfigItems(input: GetEdgeConfigItemsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_config_items", input);
}
