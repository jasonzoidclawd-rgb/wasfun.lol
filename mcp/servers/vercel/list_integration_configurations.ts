// Vercel.list_integration_configurations: List installed integration configurations for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListIntegrationConfigurationsInput = {
  installationType?: "marketplace" | "external" | "provisioning";
  /** ID of the integration */
  integrationIdOrSlug?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  view: "account" | "project";
};

export function listIntegrationConfigurations(input: ListIntegrationConfigurationsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_integration_configurations", input);
}
