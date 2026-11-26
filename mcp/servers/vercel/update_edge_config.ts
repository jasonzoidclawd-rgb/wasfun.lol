// Vercel.update_edge_config: Use this when renaming a Global Config (Edge Config) store: set its new slug by edgeConfigId. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateEdgeConfigInput = unknown;

export function updateEdgeConfig(input: UpdateEdgeConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_edge_config", input);
}
