// Vercel.delete_drive: Use this when permanently removing an unattached Vercel Drive and its stored data. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteDriveInput = {
  /** Required. */
  confirm: true;
  /** The drive name or ID. */
  name: string;
  /** The project ID or name associated with the drive. */
  projectId?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function deleteDrive(input: DeleteDriveInput): Promise<unknown> {
  return callMCPTool("Vercel", "delete_drive", input);
}
