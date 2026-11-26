// Vercel.upsert_connector_project_connection: Connect a connector to a project, or replace the environments on an existing project connection. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpsertConnectorProjectConnectionInput = {
  /** Stable connector ID or URL-encoded team-scoped UID. */
  connector: string;
  /** Vercel project ID. */
  projectId: string;
  /** Environments enabled for a connector project connection. */
  requestBody: {
    /** One or more built-in environment names or stable custom environment IDs that belong to the project. */
    environments: Array<"development" | "preview" | "production" | string>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function upsertConnectorProjectConnection(input: UpsertConnectorProjectConnectionInput): Promise<unknown> {
  return callMCPTool("Vercel", "upsert_connector_project_connection", input);
}
