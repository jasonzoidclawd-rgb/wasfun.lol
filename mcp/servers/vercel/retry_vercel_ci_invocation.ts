// Vercel.retry_vercel_ci_invocation: Retry a terminal Vercel CI invocation attempt identified by invocationId and attempt. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RetryVercelCiInvocationInput = {
  attempt: string;
  invocationId: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function retryVercelCiInvocation(input: RetryVercelCiInvocationInput): Promise<unknown> {
  return callMCPTool("Vercel", "retry_vercel_ci_invocation", input);
}
