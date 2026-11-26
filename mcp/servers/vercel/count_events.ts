// Vercel.count_events: Count custom events on a project (production only), between optional since and until timestamps. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type CountEventsInput = {
  /** OData-compliant filter. */
  filter?: string;
  /** The project identifier or the project name */
  projectId: string;
  /** Timestamp in milliseconds, or a valid Date string. */
  since?: number | string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Timestamp in milliseconds, or a valid Date string. */
  until?: number | string;
};

export function countEvents(input: CountEventsInput): Promise<unknown> {
  return callMCPTool("Vercel", "count_events", input);
}
