// Vercel.list_deployment_events: Use this when investigating why a deployment build failed or reading its build logs. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListDeploymentEventsInput = {
  builds?: 0 | 1;
  delimiter?: 0 | 1;
  /** Order of the returned events based on the timestamp. */
  direction?: "backward" | "forward";
  /** The unique identifier or hostname of the deployment. */
  idOrUrl: string;
  /** Maximum number of events to return. */
  limit?: number;
  /** Deployment build ID. */
  name?: string;
  /** Timestamp for when build logs should be pulled from. */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** HTTP status code range to filter events by. */
  statusCode?: number | string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Timestamp for when the build logs should be pulled up until. */
  until?: number;
};

export function listDeploymentEvents(input: ListDeploymentEventsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_deployment_events", input);
}
