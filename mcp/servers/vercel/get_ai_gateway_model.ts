// Vercel.get_ai_gateway_model: Use this when comparing the providers that serve one Vercel AI Gateway model. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAiGatewayModelInput = {
  /** The model ID as creator/model, such as openai/gpt-5. */
  modelId: string;
};

export function getAiGatewayModel(input: GetAiGatewayModelInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_ai_gateway_model", input);
}
