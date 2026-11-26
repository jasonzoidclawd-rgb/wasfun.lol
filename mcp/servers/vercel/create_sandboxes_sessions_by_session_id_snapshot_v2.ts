// Vercel.create_sandboxes_sessions_by_session_id_snapshot_v2: Creates a point-in-time snapshot of a running session's filesystem. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateSandboxesSessionsBySessionIdSnapshotV2Input = {
  requestBody?: {
    /** The number of milliseconds after which the snapshot will expire and be deleted. */
    expiration?: unknown | number;
  };
  /** The unique identifier of the session to snapshot. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createSandboxesSessionsBySessionIdSnapshotV2(input: CreateSandboxesSessionsBySessionIdSnapshotV2Input): Promise<unknown> {
  return callMCPTool("Vercel", "create_sandboxes_sessions_by_session_id_snapshot_v2", input);
}
