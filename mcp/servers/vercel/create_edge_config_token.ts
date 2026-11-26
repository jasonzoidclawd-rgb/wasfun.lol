// Vercel.create_edge_config_token: Create a labeled access token for an existing Global Config (Edge Config). [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateEdgeConfigTokenInput = {
  edgeConfigId: string;
  requestBody: {
    label: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createEdgeConfigToken(input: CreateEdgeConfigTokenInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_edge_config_token", input);
}
