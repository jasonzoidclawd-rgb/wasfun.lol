// Vercel.list_vercel_ci_job_runs: List the runs of a job definition within a Vercel CI invocation attempt. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListVercelCiJobRunsInput = {
  attempt: string;
  invocationId: string;
  jobDefinitionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listVercelCiJobRuns(input: ListVercelCiJobRunsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_vercel_ci_job_runs", input);
}
