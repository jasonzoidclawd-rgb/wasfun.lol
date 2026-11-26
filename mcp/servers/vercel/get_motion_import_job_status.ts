// Vercel.get-motion-import-job-status: Check a Claude motion import job. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetMotionImportJobStatusInput = {
  /** Deployment job ID returned by the import tool. */
  job_id: string;
  /** Vercel team ID or slug for the import. */
  teamId?: string;
};

export function getMotionImportJobStatus(input: GetMotionImportJobStatusInput): Promise<unknown> {
  return callMCPTool("Vercel", "get-motion-import-job-status", input);
}
