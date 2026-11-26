// Vercel.get_connector: Retrieve a connector by its stable ID or URL-encoded team-scoped UID for the selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetConnectorInput = {
  /** Stable connector ID or URL-encoded team-scoped UID. */
  connector: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getConnector(input: GetConnectorInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_connector", input);
}
