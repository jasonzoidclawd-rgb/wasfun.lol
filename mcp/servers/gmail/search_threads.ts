// Gmail.search_threads: IMPORTANT: search results are previews showing only the ~5 OLDEST messages of each thread; any newer messages in a thread are NOT included and no truncation ...
import { callMCPTool } from "../../client.ts";

export type SearchThreadsInput = {
  /** Optional. */
  includeTrash?: boolean;
  /** Optional. */
  pageSize?: number;
  /** Optional. */
  pageToken?: string;
  /** Optional. */
  query?: string;
  /** Optional. */
  view?: "THREAD_VIEW_UNSPECIFIED" | "THREAD_VIEW_METADATA_ONLY" | "THREAD_VIEW_MINIMAL" | "THREAD_VIEW_IDS_ONLY" | "THREAD_VIEW_SUMMARY";
};

export function searchThreads(input: SearchThreadsInput): Promise<unknown> {
  return callMCPTool("Gmail", "search_threads", input);
}
