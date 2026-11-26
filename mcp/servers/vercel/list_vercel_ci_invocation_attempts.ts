// Vercel.list_vercel_ci_invocation_attempts: List all attempts of a Vercel CI invocation, identified by invocationId. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListVercelCiInvocationAttemptsInput = {
  invocationId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listVercelCiInvocationAttempts(input: ListVercelCiInvocationAttemptsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_vercel_ci_invocation_attempts", input);
}
