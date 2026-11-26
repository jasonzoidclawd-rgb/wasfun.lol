// Google_Drive.download_file_content: Call this tool to download the content of a Drive file as a base64 encoded string.
import { callMCPTool } from "../../client.ts";

export type DownloadFileContentInput = {
  /** Optional. */
  exportMimeType?: string;
  /** Required. */
  fileId: string;
  /** Optional. */
  revisionId?: string;
};

export function downloadFileContent(input: DownloadFileContentInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "download_file_content", input);
}
