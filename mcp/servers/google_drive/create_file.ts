// Google_Drive.create_file: FILE REFERENCES: to upload a file you can read here, don't type its base64; set base64Content to a file reference, sha256:<64 lowercase hex>:<its absolute pa... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateFileInput = {
  /** Optional. */
  base64Content?: string;
  /** Deprecated: Use `base64Content` or `textContent` instead. */
  content?: string;
  /** The mime type of the content being uploaded. */
  contentMimeType?: string;
  /** Set to true to retain the passed in content mime type and not convert to a Google type. */
  disableConversionToGoogleType?: boolean;
  /** Set to true to disable inherited permissions on the created folder, restricting access to only users with direct permissions on the folder. */
  inheritedPermissionsDisabled?: boolean;
  /** Deprecated: DO NOT USE!! */
  mimeType?: string;
  /** The parent id of the file. */
  parentId?: string;
  /** Optional. */
  pregeneratedId?: string;
  /** Optional. */
  textContent?: string;
  /** Required. */
  title: string;
};

export function createFile(input: CreateFileInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "create_file", input);
}
