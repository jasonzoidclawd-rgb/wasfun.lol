// Vercel.get_ai_gateway_leaderboard: Use this when asking which models, model labs, apps, or inference providers are most used on Vercel AI Gateway. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAiGatewayLeaderboardInput = {
  /** Which ranking to return. */
  dataset: "models" | "labs" | "apps" | "providers";
  /** The day to return for models and labs, as YYYY-MM-DD. */
  date?: string;
  /** Maximum rows to return. */
  limit?: number;
  /** What models and labs are ranked by. */
  metric?: "requests" | "tokens" | "spend" | "imageCount" | "videoCount";
  /** Only count text, image, or video usage, for models and labs. */
  modality?: "all" | "text" | "image" | "video";
  /** Rows to skip. */
  offset?: number;
};

export function getAiGatewayLeaderboard(input: GetAiGatewayLeaderboardInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_ai_gateway_leaderboard", input);
}
