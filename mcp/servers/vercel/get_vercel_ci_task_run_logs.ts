// Vercel.get_vercel_ci_task_run_logs: Get the log lines available so far for one task run attempt of a Vercel CI job run. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiTaskRunLogsInput = {
  attempt: string;
  invocationId: string;
  jobDefinitionId: string;
  /** Only return log lines with one of these levels. */
  level?: Array<"trace" | "debug" | "command" | "info" | "warn" | "error" | "systemError" | "fatal">;
  runAttempt: string;
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  taskDefinitionId: string;
  taskRunAttempt: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiTaskRunLogs(input: GetVercelCiTaskRunLogsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_task_run_logs", input);
}
