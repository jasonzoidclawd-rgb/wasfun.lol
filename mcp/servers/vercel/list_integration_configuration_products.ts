// Vercel.list_integration_configuration_products: Returns products available for an integration configuration. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListIntegrationConfigurationProductsInput = {
  /** ID of the integration configuration */
  id: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listIntegrationConfigurationProducts(input: ListIntegrationConfigurationProductsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_integration_configuration_products", input);
}
