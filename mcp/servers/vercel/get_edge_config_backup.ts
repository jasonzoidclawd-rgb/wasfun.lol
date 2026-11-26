// Vercel.get_edge_config_backup: Read a saved Global Config (Edge Config) backup by edgeConfigId and edgeConfigBackupVersionId. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigBackupInput = {
  edgeConfigBackupVersionId: string;
  edgeConfigId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getEdgeConfigBackup(input: GetEdgeConfigBackupInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_config_backup", input);
}
