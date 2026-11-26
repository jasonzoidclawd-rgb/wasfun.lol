// Vercel.delete_session_snapshot: Use this when permanently deleting an unneeded Sandbox snapshot to free its storage. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteSessionSnapshotInput = {
  /** Required. */
  confirm: true;
  /** Team slug to use for this operation. */
  slug?: string;
  /** The unique identifier of the snapshot to delete. */
  snapshotId: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function deleteSessionSnapshot(input: DeleteSessionSnapshotInput): Promise<unknown> {
  return callMCPTool("Vercel", "delete_session_snapshot", input);
}
