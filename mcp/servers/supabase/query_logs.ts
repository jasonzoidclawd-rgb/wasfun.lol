// Supabase.query_logs: Runs a custom read-only ClickHouse SQL query against a Supabase project's unified logs stream, for filtering, aggregating, or joining across log fields more ... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type QueryLogsInput = {
  /** The end of the log window as an ISO 8601 timestamp, including a UTC "Z" suffix or explicit offset. */
  iso_timestamp_end?: string;
  /** The start of the log window as an ISO 8601 timestamp, including a UTC "Z" suffix or explicit offset. */
  iso_timestamp_start?: string;
  project_id: string;
  /** A read-only ClickHouse SQL query to run against the project's unified logs stream. */
  sql: string;
};

export function queryLogs(input: QueryLogsInput): Promise<unknown> {
  return callMCPTool("Supabase", "query_logs", input);
}
