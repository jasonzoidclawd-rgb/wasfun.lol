// Vercel.update_ai_gateway_virtual_model: Use this when changing a Vercel AI Gateway virtual model or restoring a deleted one. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateAiGatewayVirtualModelInput = unknown;

export function updateAiGatewayVirtualModel(input: UpdateAiGatewayVirtualModelInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_ai_gateway_virtual_model", input);
}
