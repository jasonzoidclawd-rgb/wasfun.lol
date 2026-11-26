// Vercel.get_vercel_ci_invocation_tree: Get the current state of a Vercel CI invocation attempt with all its job definitions, each job's latest run, and the task definitions and active task runs of... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiInvocationTreeInput = {
  /** Invocation attempt to return. */
  attempt?: string;
  invocationId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiInvocationTree(input: GetVercelCiInvocationTreeInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_invocation_tree", input);
}
