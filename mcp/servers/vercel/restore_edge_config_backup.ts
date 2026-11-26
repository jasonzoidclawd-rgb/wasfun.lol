// Vercel.restore_edge_config_backup: Restore a Global Config (Edge Config) from a backup version, identified by Global Config ID and backup version ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RestoreEdgeConfigBackupInput = {
  edgeConfigBackupVersionId: string;
  edgeConfigId: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function restoreEdgeConfigBackup(input: RestoreEdgeConfigBackupInput): Promise<unknown> {
  return callMCPTool("Vercel", "restore_edge_config_backup", input);
}
