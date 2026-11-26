// Shopify.run-analytics-query: Run a read-only ShopifyQL analytics query against the store. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type RunAnalyticsQueryInput = {
  /** The ShopifyQL query to execute */
  query: string;
};

export function runAnalyticsQuery(input: RunAnalyticsQueryInput): Promise<unknown> {
  return callMCPTool("Shopify", "run-analytics-query", input);
}
