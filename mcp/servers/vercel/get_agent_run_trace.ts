// Vercel.get_agent_run_trace: Get one page of the trace for a single Agent Run from an eve agent, including turns, messages, reasoning, tool calls, token usage, and tool input/output when... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAgentRunTraceInput = {
  /** Agent run environment, usually "production" or "preview". */
  environment?: string;
  /** Start of a custom time range: ISO 8601, Unix seconds, Unix milliseconds, "now", or a relative duration such as "12h" (12 hours before now; units s, m, h, d, w). */
  from?: string;
  /** Maximum length for individual string fields in the returned trace. */
  maxFieldLength?: number;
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
  /** Copy cursor from later to fetch the next page, with its traceStreamId. */
  traceAfterCursor?: string;
  /** Copy beforeChunk from earlier to fetch the previous page, with its traceStreamId. */
  traceBeforeChunk?: number;
  /** Copy streamId from the trace payload’s later or earlier object. */
  traceStreamId?: string;
};

export function getAgentRunTrace(input: GetAgentRunTraceInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_agent_run_trace", input);
}
