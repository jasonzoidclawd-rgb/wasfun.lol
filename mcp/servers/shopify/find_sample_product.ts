// Shopify.find-sample-product: Find placeholder sample products that help a merchant visualize a store or get product inspiration. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type FindSampleProductInput = {
  /** Widget-internal pagination control — leave unset. */
  limit?: number;
  /** A product or category of products the user might want to sell, in SINGULAR form (e.g. */
  query: string;
};

export function findSampleProduct(input: FindSampleProductInput): Promise<unknown> {
  return callMCPTool("Shopify", "find-sample-product", input);
}
