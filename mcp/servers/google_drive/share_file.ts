// Google_Drive.share_file: Call this tool to share a Google Drive file with a user, group, Google Chat space, target audience, or anyone with the link. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ShareFileInput = {
  /** Optional. */
  chatSpaceId?: string;
  /** Optional. */
  emailAddress?: string;
  /** Optional. */
  expirationTime?: string;
  /** Required. */
  fileId: string;
  /** Optional. */
  permissionId?: string;
  /** Required. */
  role: string;
};

export function shareFile(input: ShareFileInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "share_file", input);
}
