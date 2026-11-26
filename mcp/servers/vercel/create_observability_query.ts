// Vercel.create_observability_query: Run a read-only Vercel observability query for a metric and owner or project scope. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateObservabilityQueryInput = {
  requestBody: {
    /** Aggregation function to apply. */
    aggregation?: string;
    /** IANA timezone (e.g. */
    bucketTimezone?: string;
    /** End timestamp */
    endTime?: string;
    /** Filter to apply to the query. */
    filter?: string;
    /** Time bucket size */
    granularity?: Record<string, unknown>;
    /** Dimensions to group results by. */
    groupBy?: Array<string>;
    /** Maximum number of results */
    limit?: number;
    /** Metric id */
    metric: string;
    /** Rollup column to order grouped results by. */
    orderBy?: string;
    /** Direction to order grouped results by. */
    orderDirection?: "asc" | "desc";
    scope: Record<string, unknown>;
    /** Start timestamp */
    startTime?: string;
  };
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createObservabilityQuery(input: CreateObservabilityQueryInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_observability_query", input);
}
