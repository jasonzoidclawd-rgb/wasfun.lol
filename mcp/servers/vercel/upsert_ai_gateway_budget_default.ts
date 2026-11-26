// Vercel.upsert_ai_gateway_budget_default: Use this when setting a default Vercel AI Gateway spend limit for a team: the limit of every project, every team member, or every API key that has no budget ... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpsertAiGatewayBudgetDefaultInput = {
  requestBody: {
    alertThresholds?: Array<50 | 75 | 100>;
    /** Why the budget is being changed, up to 500 characters. */
    justification?: string;
    /** Default budget limit in dollars. */
    limitAmount: number;
    refreshPeriod?: "daily" | "weekly" | "monthly" | "none";
    scopeType: "project" | "api-key" | "user";
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function upsertAiGatewayBudgetDefault(input: UpsertAiGatewayBudgetDefaultInput): Promise<unknown> {
  return callMCPTool("Vercel", "upsert_ai_gateway_budget_default", input);
}
