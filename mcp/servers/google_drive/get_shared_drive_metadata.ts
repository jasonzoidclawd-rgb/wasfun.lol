// Google_Drive.get_shared_drive_metadata: Call this tool to find general metadata about a user's shared drive.
import { callMCPTool } from "../../client.ts";

export type GetSharedDriveMetadataInput = {
  /** Required. */
  sharedDriveId: string;
};

export function getSharedDriveMetadata(input: GetSharedDriveMetadataInput): Promise<unknown> {
  return callMCPTool("Google_Drive", "get_shared_drive_metadata", input);
}
