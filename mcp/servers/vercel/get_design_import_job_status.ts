// Vercel.get-design-import-job-status: Check a Claude design import job. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDesignImportJobStatusInput = {
  /** Deployment job ID returned by the import tool. */
  job_id: string;
  /** Vercel team ID or slug for the import. */
  teamId?: string;
};

export function getDesignImportJobStatus(input: GetDesignImportJobStatusInput): Promise<unknown> {
  return callMCPTool("Vercel", "get-design-import-job-status", input);
}
