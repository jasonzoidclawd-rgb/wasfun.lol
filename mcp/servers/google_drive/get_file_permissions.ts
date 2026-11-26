// Google_Drive.get_file_permissions: Call this tool to list the permissions of a Drive File.
import { callMCPTool } from "../../client.ts";

export type GetFilePermissionsInput = {
  /** Required. */
  fileId: string;
};

export function getFilePermissions(input: GetFilePermissionsInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "get_file_permissions", input);
}
