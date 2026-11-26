// Vercel.list_flags_project_connections: List Flags connections for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListFlagsProjectConnectionsInput = {
  /** The project id or name */
  projectIdOrName: string;
  /** List connections where this project is the source (default) or the consumer */
  role?: "source" | "consumer";
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listFlagsProjectConnections(input: ListFlagsProjectConnectionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_flags_project_connections", input);
}
