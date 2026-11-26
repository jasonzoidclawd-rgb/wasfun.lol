// Google_Drive.read_file_content: Call this tool to fetch a natural language representation of a known Drive file, and if specified, its comments.
import { callMCPTool } from "../../client.ts";

export type ReadFileContentInput = {
  /** Required. */
  fileId: string;
  /** Whether to include comments in the response. */
  includeComments?: boolean;
};

export function readFileContent(input: ReadFileContentInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "read_file_content", input);
}
