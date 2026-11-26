// Vercel.fork_drive: Use this when copying an existing Vercel Drive into a new drive in the same project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ForkDriveInput = {
  /** Name of the source drive to fork. */
  name: string;
  /** The project ID or name associated with the drive. */
  projectId: string;
  requestBody: {
    /** Name for the forked drive. */
    name: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function forkDrive(input: ForkDriveInput): Promise<unknown> {
  return callMCPTool("Vercel", "fork_drive", input);
}
