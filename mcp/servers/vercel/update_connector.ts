// Vercel.update_connector: Update metadata, trigger enablement, and event subscriptions for an existing connector ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateConnectorInput = unknown;

export function updateConnector(input: UpdateConnectorInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_connector", input);
}
