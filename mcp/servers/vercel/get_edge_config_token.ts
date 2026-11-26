// Vercel.get_edge_config_token: Retrieve metadata about one Global Config (Edge Config) token, identified by Global Config ID and token. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigTokenInput = {
  edgeConfigId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  token: string;
};

export function getEdgeConfigToken(input: GetEdgeConfigTokenInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_config_token", input);
}
