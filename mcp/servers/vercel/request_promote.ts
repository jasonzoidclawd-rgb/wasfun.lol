// Vercel.request_promote: Promote an existing deployment to production for a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RequestPromoteInput = {
  deploymentId: string;
  projectId: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function requestPromote(input: RequestPromoteInput): Promise<unknown> {
  return callMCPTool("Vercel", "request_promote", input);
}
