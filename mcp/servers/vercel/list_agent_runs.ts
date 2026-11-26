// Vercel.list_agent_runs: List Agent Runs for a Vercel project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAgentRunsInput = {
  /** Agent run environment, usually "production" or "preview". */
  environment?: string;
  /** Start of a custom time range: ISO 8601, Unix seconds, Unix milliseconds, "now", or a relative duration such as "12h" (12 hours before now; units s, m, h, d, w). */
  from?: string;
  /** 1-based page number. */
  page?: number;
  /** Number of runs per page. */
  pageSize?: number;
  /** Preset time range to query. */
  period?: "5m" | "15m" | "1h" | "6h" | "12h" | "1d" | "3d" | "7d" | "14d" | "30d" | "90d";
  /** The ID or slug of the project. */
  projectId: string;
  /** Text to match against Agent Run titles. */
  search?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** End of a custom time range: ISO 8601, Unix seconds, Unix milliseconds, "now", or a relative duration such as "1h" (1 hour before now; units s, m, h, d, w). */
  to?: string;
};

export function listAgentRuns(input: ListAgentRunsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_agent_runs", input);
}
