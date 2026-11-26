// Vercel.list_ai_gateway_rules: Use this when checking how a team's Vercel AI Gateway routing rules change or block model requests. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAiGatewayRulesInput = {
  /** The nextCursor from the previous call, to get the next page. */
  cursor?: string;
  /** Also return rules that are turned off. */
  includeDisabled?: boolean;
  /** Maximum rules to return. */
  limit?: number;
  /** The ID (team_...) or slug of the team that owns the AI Gateway configuration. */
  teamId: string;
};

export function listAiGatewayRules(input: ListAiGatewayRulesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_ai_gateway_rules", input);
}
