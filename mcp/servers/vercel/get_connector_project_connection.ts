// Vercel.get_connector_project_connection: Get the configuration that connects a connector to a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetConnectorProjectConnectionInput = {
  /** Stable connector ID or URL-encoded team-scoped UID. */
  connector: string;
  /** Vercel project ID. */
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getConnectorProjectConnection(input: GetConnectorProjectConnectionInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_connector_project_connection", input);
}
