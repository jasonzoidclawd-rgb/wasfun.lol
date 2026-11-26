// Vercel.create_trace_session: Create a short-lived trace session token (JWT) scoped to a deployment hostname in a project, for tracing requests to that deployment. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateTraceSessionInput = {
  requestBody?: {
    /** The deployment hostname to scope the trace session to. */
    hostname: string;
    /** The project ID the deployment belongs to. */
    projectId: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createTraceSession(input: CreateTraceSessionInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_trace_session", input);
}
