// Vercel.get_vercel_ci_invocation_logs: Get log lines for a Vercel CI invocation attempt, optionally filtered by log level. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiInvocationLogsInput = {
  attempt: string;
  invocationId: string;
  /** Only return log lines with one of these levels. */
  level?: Array<"trace" | "debug" | "command" | "info" | "warn" | "error" | "systemError" | "fatal">;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiInvocationLogs(input: GetVercelCiInvocationLogsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_invocation_logs", input);
}
