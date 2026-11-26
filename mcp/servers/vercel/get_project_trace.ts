// Vercel.get_project_trace: Get the resolved OpenTelemetry trace for a project by trace ID or Vercel request ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetProjectTraceInput = {
  /** The project ID or name. */
  projectId: string;
  /** The Vercel request ID associated with the trace. */
  requestId?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId?: string;
  /** The 32-character hexadecimal trace ID. */
  traceId?: string;
};

export function getProjectTrace(input: GetProjectTraceInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_project_trace", input);
}
