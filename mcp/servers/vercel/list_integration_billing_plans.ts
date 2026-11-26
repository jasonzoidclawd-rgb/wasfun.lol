// Vercel.list_integration_billing_plans: Get a list of billing plans for an integration and product. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListIntegrationBillingPlansInput = {
  integrationConfigurationId?: string;
  integrationIdOrSlug: string;
  metadata?: string;
  productIdOrSlug: string;
  /** Team slug to use for this operation. */
  slug?: string;
  source?: "marketplace" | "deploy-button" | "external" | "v0" | "resource-claims" | "cli" | "oauth" | "backoffice" | "import-recommended-integrations" | "organization";
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listIntegrationBillingPlans(input: ListIntegrationBillingPlansInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_integration_billing_plans", input);
}
