// Vercel.get-dashboard-import-job-status: Check a Claude dashboard import job. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDashboardImportJobStatusInput = {
  /** Deployment job ID returned by the import tool. */
  job_id: string;
  /** Vercel team ID or slug for the import. */
  teamId?: string;
};

export function getDashboardImportJobStatus(input: GetDashboardImportJobStatusInput): Promise<unknown> {
  return callMCPTool("Vercel", "get-dashboard-import-job-status", input);
}
