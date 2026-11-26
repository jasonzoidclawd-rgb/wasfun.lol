// Vercel.get_vercel_ci_task_logs: Returns log lines for the tasks of an invocation attempt in a single request, grouped by task. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiTaskLogsInput = {
  attempt: string;
  /** Only return completed tasks with one of these conclusions. */
  conclusion?: Array<"succeeded" | "cached" | "failed" | "skipped">;
  invocationId: string;
  /** Only return log lines with one of these levels. */
  level?: Array<"trace" | "debug" | "command" | "info" | "warn" | "error" | "systemError" | "fatal">;
  /** Maximum number of tasks to return (default: 10, max: 25). */
  limit?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Only return tasks with one of these names (e.g., \"web#test\"). */
  task?: Array<string>;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiTaskLogs(input: GetVercelCiTaskLogsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_task_logs", input);
}
