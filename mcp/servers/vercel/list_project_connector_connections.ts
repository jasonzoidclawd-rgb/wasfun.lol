// Vercel.list_project_connector_connections: List the connectors connected to a project and the environments where each connection is available. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListProjectConnectorConnectionsInput = {
  /** Cursor from `pagination.next` on the previous response. */
  cursor?: string;
  /** Maximum number of connector connections to return. */
  limit?: number;
  /** Vercel project ID. */
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listProjectConnectorConnections(input: ListProjectConnectorConnectionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_project_connector_connections", input);
}
