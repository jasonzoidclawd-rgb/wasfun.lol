// Vercel.list_ai_gateway_virtual_models: Use this when finding a team's Vercel AI Gateway virtual models, the reusable model configurations that requests call as vmc/<slug>. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAiGatewayVirtualModelsInput = {
  /** The nextCursor from the previous call, to get the next page. */
  cursor?: string;
  /** Also return virtual models whose status is archived. */
  includeArchived?: boolean;
  /** Maximum virtual models to return. */
  limit?: number;
  /** The ID (team_...) or slug of the team that owns the AI Gateway configuration. */
  teamId: string;
};

export function listAiGatewayVirtualModels(input: ListAiGatewayVirtualModelsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_ai_gateway_virtual_models", input);
}
