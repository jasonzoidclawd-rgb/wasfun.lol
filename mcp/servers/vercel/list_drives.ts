// Vercel.list_drives: Use this when finding persistent Vercel Drives in a known project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListDrivesInput = {
  /** Opaque pagination cursor from a previous response. */
  cursor?: string;
  /** Maximum number of drives to return in the response. */
  limit?: number;
  /** Filter drives whose name starts with this prefix. */
  namePrefix?: string;
  /** The project ID or name associated with the drives. */
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Field to sort drives by. */
  sortBy?: "createdAt" | "updatedAt" | "name";
  /** Sort direction for results. */
  sortOrder?: "asc" | "desc";
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listDrives(input: ListDrivesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_drives", input);
}
