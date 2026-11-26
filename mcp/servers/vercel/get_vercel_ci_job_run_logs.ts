// Vercel.get_vercel_ci_job_run_logs: Get the log lines available so far for one run attempt of a Vercel CI job. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiJobRunLogsInput = {
  attempt: string;
  invocationId: string;
  jobDefinitionId: string;
  /** Only return log lines with one of these levels. */
  level?: Array<"trace" | "debug" | "command" | "info" | "warn" | "error" | "systemError" | "fatal">;
  runAttempt: string;
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiJobRunLogs(input: GetVercelCiJobRunLogsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_job_run_logs", input);
}
