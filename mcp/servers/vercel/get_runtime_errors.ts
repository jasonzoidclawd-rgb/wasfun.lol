// Vercel.get_runtime_errors: Use this when investigating production errors or finding the most frequent runtime failures in a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetRuntimeErrorsInput = {
  /** The project ID to get runtime errors for. */
  projectId: string;
  /** Comma-separated route paths to filter by (e.g. */
  routes?: string;
  /** Start of the window as an ISO date or relative lookback from now (e.g. */
  since?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Optional end of the window as an ISO date, relative lookback, or "now". */
  until?: string;
};

export function getRuntimeErrors(input: GetRuntimeErrorsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_runtime_errors", input);
}
