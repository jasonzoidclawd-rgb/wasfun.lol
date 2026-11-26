// Vercel.get_vercel_ci_job_definition: Get a single job definition of a Vercel CI invocation attempt by jobDefinitionId. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiJobDefinitionInput = {
  attempt: string;
  invocationId: string;
  jobDefinitionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiJobDefinition(input: GetVercelCiJobDefinitionInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_job_definition", input);
}
