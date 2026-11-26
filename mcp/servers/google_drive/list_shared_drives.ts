// Google_Drive.list_shared_drives: Search for shared drives using a structured query (syntax: `query_term operator values`).
import { callMCPTool } from "../../client.ts";

export type ListSharedDrivesInput = {
  /** The maximum number of shared drives to return in each page. */
  pageSize?: number;
  /** The page token to use for pagination. */
  pageToken?: string;
  /** The query to search for shared drives. */
  query?: string;
};

export function listSharedDrives(input: ListSharedDrivesInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "list_shared_drives", input);
}
