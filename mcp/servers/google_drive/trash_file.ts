// Google_Drive.trash_file: Moves a Google Drive file to the user's trash. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type TrashFileInput = {
  /** Required. */
  fileId: string;
};

export function trashFile(input: TrashFileInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "trash_file", input);
}
