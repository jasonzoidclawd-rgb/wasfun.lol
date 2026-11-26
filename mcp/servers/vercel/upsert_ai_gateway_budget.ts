// Vercel.upsert_ai_gateway_budget: Use this when setting or changing a Vercel AI Gateway spend limit for a whole team, one project, or one team member. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpsertAiGatewayBudgetInput = {
  requestBody: {
    alertThresholds?: Array<50 | 75 | 100>;
    /** Whether BYOK usage counts toward this budget. */
    includeByokInQuota?: boolean;
    /** Why the budget is being changed, up to 500 characters. */
    justification?: string;
    /** Budget limit in dollars. */
    limitAmount: number;
    /** Required when scopeType is \"project\". */
    projectId?: string;
    refreshPeriod?: "daily" | "weekly" | "monthly" | "none";
    scopeType: "team" | "project" | "user";
    /** Required when scopeType is \"user\". */
    userId?: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function upsertAiGatewayBudget(input: UpsertAiGatewayBudgetInput): Promise<unknown> {
  return callMCPTool("Vercel", "upsert_ai_gateway_budget", input);
}
