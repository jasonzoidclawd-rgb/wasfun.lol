// Vercel.update_ai_gateway_rule: Use this when turning a Vercel AI Gateway routing rule on or off, or changing its target model, deny reason, or description. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateAiGatewayRuleInput = unknown;

export function updateAiGatewayRule(input: UpdateAiGatewayRuleInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_ai_gateway_rule", input);
}
