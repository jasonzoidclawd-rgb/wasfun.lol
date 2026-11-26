// Vercel.get_edge_config_backups: List saved backup versions of a Global Config (Edge Config) store by edgeConfigId, with pagination. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeConfigBackupsInput = {
  edgeConfigId: string;
  limit?: number;
  metadata?: string;
  next?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getEdgeConfigBackups(input: GetEdgeConfigBackupsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_edge_config_backups", input);
}
