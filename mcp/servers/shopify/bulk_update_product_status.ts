// Shopify.bulk-update-product-status: Update the status of multiple products at once. [can change data]
import { callMCPTool } from "../../client.ts";

export type BulkUpdateProductStatusInput = {
  /** GID of a collection whose products should be updated (e.g. */
  collectionId?: string;
  /** List of product GIDs to update. */
  productIds?: Array<string>;
  /** Target status for all products */
  status: "ACTIVE" | "DRAFT" | "ARCHIVED";
};

export function bulkUpdateProductStatus(input: BulkUpdateProductStatusInput): Promise<unknown> {
  return callMCPTool("Shopify", "bulk-update-product-status", input);
}
