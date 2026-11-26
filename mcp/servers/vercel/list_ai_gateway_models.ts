// Vercel.list_ai_gateway_models: Use this when choosing a model on Vercel AI Gateway or checking what one costs. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAiGatewayModelsInput = {
  /** Maximum models to return. */
  limit?: number;
  /** Models to skip. */
  offset?: number;
  /** Case-insensitive text to find in the model ID or name, such as "claude" or "gpt-5". */
  query?: string;
  /** Only models of this type. */
  type?: "language" | "embedding" | "image" | "video" | "speech" | "transcription" | "reranking" | "realtime" | "evaluation";
};

export function listAiGatewayModels(input: ListAiGatewayModelsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_ai_gateway_models", input);
}
