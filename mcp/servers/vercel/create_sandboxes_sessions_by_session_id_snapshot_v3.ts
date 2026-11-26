// Vercel.create_sandboxes_sessions_by_session_id_snapshot_v3: Creates a point-in-time snapshot of a running session's filesystem. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateSandboxesSessionsBySessionIdSnapshotV3Input = {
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

export function createSandboxesSessionsBySessionIdSnapshotV3(input: CreateSandboxesSessionsBySessionIdSnapshotV3Input): Promise<unknown> {
  return callMCPTool("Vercel", "create_sandboxes_sessions_by_session_id_snapshot_v3", input);
}
