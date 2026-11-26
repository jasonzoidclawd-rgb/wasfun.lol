// Vercel.get_ai_gateway_virtual_model: Use this when reading the full configuration of one Vercel AI Gateway virtual model: its target model or models, provider order and restrictions, inference r... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAiGatewayVirtualModelInput = {
  /** The virtual model slug, such as fast-chat or vmc/fast-chat. */
  slug: string;
  /** The ID (team_...) or slug of the team that owns the AI Gateway configuration. */
  teamId: string;
};

export function getAiGatewayVirtualModel(input: GetAiGatewayVirtualModelInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_ai_gateway_virtual_model", input);
}
