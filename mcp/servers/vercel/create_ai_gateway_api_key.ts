// Vercel.create_ai_gateway_api_key: Use this when the user asks for a new Vercel AI Gateway API key, the credential that authenticates requests to AI Gateway. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateAiGatewayApiKeyInput = {
  /** The percentages of the budget at which Vercel sends a spend alert. */
  alertThresholds?: Array<50 | 75 | 100>;
  /** The spend budget of the key in USD, at least 1. */
  amount?: number;
  /** How long the key stays valid, counted from now. */
  expiration: "7d" | "30d" | "60d" | "90d" | "1y" | "none";
  /** Also count requests that use the team's own provider credentials (BYOK) toward the budget. */
  includeByok?: boolean;
  /** A name for the key. */
  name?: string;
  /** How often the budget starts again. */
  refreshPeriod?: "daily" | "weekly" | "monthly" | "none";
  /** The ID (team_...) or slug of the team that owns the new key. */
  teamId: string;
  /** Limit the key to Vercel Token Pass: it spends only the team's Token Pass credits, on Token Pass models only. */
  tokenPass?: boolean;
};

export function createAiGatewayApiKey(input: CreateAiGatewayApiKeyInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_ai_gateway_api_key", input);
}
