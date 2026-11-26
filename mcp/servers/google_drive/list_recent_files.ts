// Google_Drive.list_recent_files: Call this tool to find recent files for a user specified a sort order.
import { callMCPTool } from "../../client.ts";

export type ListRecentFilesInput = {
  /** If `true`, the content snippet will be excluded from the response. */
  excludeContentSnippets?: boolean;
  /** Optional. */
  includeExternalityState?: boolean;
  /** The sort order for the files. */
  orderBy?: string;
  /** The maximum number of files to return. */
  pageSize?: number;
  /** The page token to use for pagination. */
  pageToken?: string;
  /** Optional. */
  snippetVerbosity?: "UNSPECIFIED" | "BRIEF" | "MEDIUM" | "DETAILED" | "MAX_ALLOWED";
};

export function listRecentFiles(input: ListRecentFilesInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "list_recent_files", input);
}
