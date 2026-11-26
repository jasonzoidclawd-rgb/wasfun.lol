// Vercel.get_runtime_logs: Use this when reading application output (console.log, warnings, errors) that the functions and daemons of a project wrote at runtime, as individual log reco... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetRuntimeLogsInput = {
  /** Only return logs from this deployment ID (dpl_...) or deployment URL. */
  deploymentId?: string;
  /** Filter by environment: "production" or "preview". */
  environment?: "production" | "preview";
  /** Return counts grouped by this attribute instead of individual log lines. */
  group_by?: "requestPath" | "level" | "source" | "deploymentId" | "branch";
  /** Only return these log levels, for example ["error", "fatal"]. */
  level?: Array<"error" | "warning" | "info" | "fatal">;
  /** Maximum number of log entries to return. */
  limit?: number;
  /** The project ID (prj_...) or name to read runtime logs from. */
  projectId: string;
  /** Full-text search term that matching log records must contain, for example "ECONNRESET". */
  query?: string;
  /** Filter by specific request ID. */
  requestId?: string;
  /** Start of the window as an ISO date or relative lookback from now (e.g., "15m", "30m"). */
  since?: string;
  /** Filter by raw log source(s): function or daemon. */
  source?: Array<"function" | "daemon">;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Optional end of the window as an ISO date, relative lookback, or "now". */
  until?: string;
};

export function getRuntimeLogs(input: GetRuntimeLogsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_runtime_logs", input);
}
