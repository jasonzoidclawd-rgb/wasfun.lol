// Google_Drive.list_file_revisions: Call this tool to list the revisions of a Google Drive file.
import { callMCPTool } from "../../client.ts";

export type ListFileRevisionsInput = {
  /** Required. */
  fileId: string;
};

export function listFileRevisions(input: ListFileRevisionsInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "list_file_revisions", input);
}
