// Vercel.list_session_snapshots: Retrieves a paginated list of snapshots for a specific project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListSessionSnapshotsInput = {
  /** Opaque pagination cursor from a previous response. */
  cursor?: string;
  /** Maximum number of snapshots to return in the response. */
  limit?: number;
  /** Name for the sandbox. */
  name?: string;
  /** The unique identifier or name of the project to list snapshots for. */
  project: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Sort direction for results by creation time. */
  sortOrder?: "asc" | "desc";
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listSessionSnapshots(input: ListSessionSnapshotsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_session_snapshots", input);
}
