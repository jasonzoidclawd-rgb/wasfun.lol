// Shopify.show-collective-products: Render one curated Shopify Collective product shelf from canonical product IDs.
import { callMCPTool } from "../../client.ts";

export type ShowCollectiveProductsInput = {
  /** One to 10 decimal Collective product ID strings in display order, for example ["1"]. */
  productIds: Array<string>;
  /** A short user-facing heading for the curated shelf. */
  title: string;
};

export function showCollectiveProducts(input: ShowCollectiveProductsInput): Promise<unknown> {
  return callMCPTool("Shopify", "show-collective-products", input);
}
