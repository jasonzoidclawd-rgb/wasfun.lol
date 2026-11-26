// Vercel.list_vercel_ci_task_definitions: List the task definitions of a Vercel CI job run attempt. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListVercelCiTaskDefinitionsInput = {
  attempt: string;
  invocationId: string;
  jobDefinitionId: string;
  runAttempt: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listVercelCiTaskDefinitions(input: ListVercelCiTaskDefinitionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_vercel_ci_task_definitions", input);
}
