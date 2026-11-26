// Vercel.list_connector_project_connections: List the projects connected to a connector and the environments where each connection is available. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListConnectorProjectConnectionsInput = {
  /** Stable connector ID or URL-encoded team-scoped UID. */
  connector: string;
  /** Cursor from `pagination.next` on the previous response. */
  cursor?: string;
  /** Maximum number of project connections to return. */
  limit?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listConnectorProjectConnections(input: ListConnectorProjectConnectionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_connector_project_connections", input);
}
