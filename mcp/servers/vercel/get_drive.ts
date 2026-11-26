// Vercel.get_drive: Use this when reading one Vercel Drive by name or drive ID, for example to check its size, region, or whether it exists. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDriveInput = {
  /** The drive name or ID. */
  nameOrId: string;
  /** The project ID or name associated with the drive. */
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDrive(input: GetDriveInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_drive", input);
}
