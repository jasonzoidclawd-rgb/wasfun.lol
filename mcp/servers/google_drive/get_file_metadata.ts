// Google_Drive.get_file_metadata: Call this tool to find general metadata about a user's Drive file.
import { callMCPTool } from "../../client.ts";

export type GetFileMetadataInput = {
  /** If `true`, the content snippet will be excluded from the response. */
  excludeContentSnippets?: boolean;
  /** Required. */
  fileId: string;
  /** Optional. */
  includeExternalityState?: boolean;
  /** Optional. */
  includeRichMetadata?: boolean;
  /** Optional. */
  snippetVerbosity?: "UNSPECIFIED" | "BRIEF" | "MEDIUM" | "DETAILED" | "MAX_ALLOWED";
};

export function getFileMetadata(input: GetFileMetadataInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "get_file_metadata", input);
}
