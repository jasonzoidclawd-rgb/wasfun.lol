// Vercel.get_edge_config_tokens: List all tokens of a Global Config (Edge Config). [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigTokensInput = {
  edgeConfigId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getEdgeConfigTokens(input: GetEdgeConfigTokensInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_config_tokens", input);
}
