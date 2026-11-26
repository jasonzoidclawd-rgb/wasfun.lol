// Vercel.get_session_snapshot: Retrieves detailed information about a specific snapshot, including its creation time, size, expiration date, and the source session it was created from. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetSessionSnapshotInput = {
  /** Team slug to use for this operation. */
  slug?: string;
  /** The unique identifier of the snapshot to retrieve. */
  snapshotId: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getSessionSnapshot(input: GetSessionSnapshotInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_session_snapshot", input);
}
