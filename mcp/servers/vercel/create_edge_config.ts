// Vercel.create_edge_config: Use this when creating a new Global Config (Edge Config) store. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateEdgeConfigInput = {
  requestBody: {
    items?: Record<string, unknown>;
    slug: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createEdgeConfig(input: CreateEdgeConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_edge_config", input);
}
