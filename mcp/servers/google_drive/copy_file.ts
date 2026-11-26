// Google_Drive.copy_file: Call this tool to copy an existing File in Google Drive. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CopyFileInput = {
  /** Required. */
  fileId: string;
  /** The parent id of the newly created file. */
  parentId?: string;
  /** Optional. */
  pregeneratedId?: string;
  /** The title of the newly created file. */
  title?: string;
};

export function copyFile(input: CopyFileInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "copy_file", input);
}
