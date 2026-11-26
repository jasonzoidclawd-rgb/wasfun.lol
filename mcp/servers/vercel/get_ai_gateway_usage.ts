// Vercel.get_ai_gateway_usage: Use this when measuring a team's Vercel AI Gateway spend, request volume, token usage, or latency. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAiGatewayUsageInput = {
  /** Also return a time series with this bucket size. */
  granularity?: "hour" | "day";
  /** Break the totals down by this dimension. */
  groupBy?: "aiModel" | "aiProvider" | "aiModelType" | "projectId" | "environment" | "httpStatus" | "isByok";
  /** Maximum groups to return. */
  limit?: number;
  /** Metrics to return. */
  metrics?: Array<"cost" | "count" | "input_tokens" | "output_tokens" | "time_to_first_token_ms" | "request_duration_ms">;
  /** Only usage from this project. */
  projectId?: string;
  /** Start of the window as an ISO date or relative lookback from now (e.g. */
  since?: string;
  /** The team ID (team_...) for team-wide usage. */
  teamId: string;
  /** Optional end of the window as an ISO date, relative lookback, or "now". */
  until?: string;
};

export function getAiGatewayUsage(input: GetAiGatewayUsageInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_ai_gateway_usage", input);
}
