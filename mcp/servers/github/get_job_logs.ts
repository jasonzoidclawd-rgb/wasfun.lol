// github.get_job_logs: Get logs for GitHub Actions workflow jobs.
import { callMCPTool } from "../../client.ts";

export type GetJobLogsInput = {
  /** When true, gets logs for all failed jobs in the workflow run specified by run_id. */
  failed_only?: boolean;
  /** The unique identifier of the workflow job. */
  job_id?: number;
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
  /** Returns actual log content instead of URLs */
  return_content?: boolean;
  /** The unique identifier of the workflow run. */
  run_id?: number;
  /** Number of lines to return from the end of the log */
  tail_lines?: number;
};

export function getJobLogs(input: GetJobLogsInput): Promise<unknown> {
  return callMCPTool("github", "get_job_logs", input);
}
