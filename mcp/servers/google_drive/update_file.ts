// Google_Drive.update_file: Call this tool to update the metadata of, or lock/unlock, a Google Drive file. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateFileInput = {
  /** Optional. */
  description?: string;
  /** Optional. */
  downloadRestriction?: unknown;
  /** Optional. */
  etag?: string;
  /** Required. */
  fileId: string;
  /** The updated color of the folder, as an RGB hex string in the format `#RRGGBB` (e.g. */
  folderColorRgb?: string;
  /** Optional. */
  inheritedPermissionsDisabled?: boolean;
  /** The updated parent id of the file. */
  parentId?: string;
  /** Optional. */
  readOnly?: boolean;
  /** Optional. */
  readOnlyReason?: string;
  /** Updates the starred state of the file. */
  starred?: boolean;
  /** The updated title of the file. */
  title?: string;
  /** Optional. */
  writersCanShare?: boolean;
};

export function updateFile(input: UpdateFileInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "update_file", input);
}
