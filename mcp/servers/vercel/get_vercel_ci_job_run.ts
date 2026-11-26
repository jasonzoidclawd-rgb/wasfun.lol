// Vercel.get_vercel_ci_job_run: Get one run attempt (runAttempt) of a job definition within a Vercel CI invocation attempt. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiJobRunInput = {
  attempt: string;
  invocationId: string;
  jobDefinitionId: string;
  runAttempt: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiJobRun(input: GetVercelCiJobRunInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_job_run", input);
}
