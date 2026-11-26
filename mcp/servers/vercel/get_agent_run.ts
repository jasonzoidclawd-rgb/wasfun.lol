// Vercel.get_agent_run: Get detailed metadata for a single Agent Run from an eve agent, returned as the Agent Runs API JSON for that run: events, workflow metadata, usage, and subag... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAgentRunInput = {
  /** Agent run environment, usually "production" or "preview". */
  environment?: string;
  /** Start of a custom time range: ISO 8601, Unix seconds, Unix milliseconds, "now", or a relative duration such as "12h" (12 hours before now; units s, m, h, d, w). */
  from?: string;
  /** Preset time range to query. */
  period?: "5m" | "15m" | "1h" | "6h" | "12h" | "1d" | "3d" | "7d" | "14d" | "30d" | "90d";
  /** The ID or slug of the project. */
  projectId: string;
  /** ID of the Agent Run to inspect. */
  runId: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** End of a custom time range: ISO 8601, Unix seconds, Unix milliseconds, "now", or a relative duration such as "1h" (1 hour before now; units s, m, h, d, w). */
  to?: string;
};

export function getAgentRun(input: GetAgentRunInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_agent_run", input);
}
