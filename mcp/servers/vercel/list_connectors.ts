// Vercel.list_connectors: List connectors that belong to a team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListConnectorsInput = {
  /** Cursor from `pagination.next` on the previous response. */
  cursor?: string;
  /** Maximum number of connectors to return. */
  limit?: number;
  /** Return only connectors connected to this project. */
  projectId?: string;
  /** Search connector names, UIDs, and services. */
  search?: string;
  /** Comma-separated provider or service identifiers. */
  service?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Sort by name in ascending order, or by creation or update time in descending order. */
  sort?: "name" | "createdAt" | "updatedAt";
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Comma-separated connector types: `slack`, `discord`, `github`, `linear`, `linq`, `salesforce`, `sendblue`, `snowflake`, `snowflake-wif`, `microsoft-entra`, `... */
  type?: string;
};

export function listConnectors(input: ListConnectorsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_connectors", input);
}
