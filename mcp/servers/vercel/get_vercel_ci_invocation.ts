// Vercel.get_vercel_ci_invocation: Get one attempt of a Vercel CI invocation, identified by invocationId and attempt. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetVercelCiInvocationInput = {
  attempt: string;
  invocationId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getVercelCiInvocation(input: GetVercelCiInvocationInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_vercel_ci_invocation", input);
}
