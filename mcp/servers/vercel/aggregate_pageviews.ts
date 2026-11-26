// Vercel.aggregate_pageviews: Counts pageviews on a project, within the requested date range. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type AggregatePageviewsInput = {
  /** Up to two dimensions used to break down results. */
  by: Array<unknown>;
  /** OData-compliant filter. */
  filter?: string;
  /** Number of distinct results, default to 10. */
  limit?: number;
  /** The project identifier or the project name */
  projectId: string;
  /** Timestamp in milliseconds, or a valid Date string. */
  since: number | string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Timestamp in milliseconds, or a valid Date string. */
  until: number | string;
};

export function aggregatePageviews(input: AggregatePageviewsInput): Promise<unknown> {
  return callMCPTool("Vercel", "aggregate_pageviews", input);
}
