// Vercel.list_vercel_ci_task_runs: List the task runs of a job run attempt within a Vercel CI invocation attempt. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListVercelCiTaskRunsInput = {
  attempt: string;
  invocationId: string;
  jobDefinitionId: string;
  runAttempt: string;
  /** Team slug to use for this operation. */
  slug?: string;
  taskRunAttempt?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listVercelCiTaskRuns(input: ListVercelCiTaskRunsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_vercel_ci_task_runs", input);
}
