// Google_Drive.search_files: Search for Drive files using a structured query (syntax: `query_term operator values`).
import { callMCPTool } from "../../client.ts";

export type SearchFilesInput = {
  /** If `true`, the content snippet will be excluded from the response. */
  excludeContentSnippets?: boolean;
  /** Optional. */
  includeExternalityState?: boolean;
  /** Optional. */
  includeRichMetadata?: boolean;
  /** Optional. */
  orderBy?: string;
  /** The maximum number of files to return in each page. */
  pageSize?: number;
  /** The page token to use for pagination. */
  pageToken?: string;
  /** The search query. */
  query?: string;
  /** Optional. */
  snippetVerbosity?: "UNSPECIFIED" | "BRIEF" | "MEDIUM" | "DETAILED" | "MAX_ALLOWED";
};

export function searchFiles(input: SearchFilesInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "search_files", input);
}
