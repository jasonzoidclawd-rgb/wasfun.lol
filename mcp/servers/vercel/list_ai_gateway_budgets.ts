// Vercel.list_ai_gateway_budgets: Use this when checking a team's Vercel AI Gateway spend limits and how much of each is used. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAiGatewayBudgetsInput = {
  /** The nextCursor from the previous call, to get the next page. */
  cursor?: string;
  /** Return the default budgets that apply to every project, member, or API key without its own budget, instead of individual budgets. */
  defaults?: boolean;
  /** Maximum budgets to return. */
  limit?: number;
  /** Only the budget of this project ID (prj_...), user ID, or API key ID. */
  scopeId?: string;
  /** Only budgets of this scope. */
  scopeType?: "team" | "project" | "user" | "api-key";
  /** The ID (team_...) or slug of the team that owns the AI Gateway configuration. */
  teamId: string;
};

export function listAiGatewayBudgets(input: ListAiGatewayBudgetsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_ai_gateway_budgets", input);
}
