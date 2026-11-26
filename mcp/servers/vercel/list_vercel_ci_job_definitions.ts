// Vercel.list_vercel_ci_job_definitions: List the job definitions of a Vercel CI invocation attempt. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListVercelCiJobDefinitionsInput = {
  attempt: string;
  invocationId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listVercelCiJobDefinitions(input: ListVercelCiJobDefinitionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_vercel_ci_job_definitions", input);
}
