// Shopify.search-collective-product-candidates: Find and judge Shopify Collective products PRIVATELY before showing one selected shelf.
import { callMCPTool } from "../../client.ts";

export type SearchCollectiveProductCandidatesInput = {
  /** Omit for the initial candidate batch. */
  attempt?: "INITIAL" | "CORRECTION";
  /** One to three independent concrete product noun phrases, searched concurrently. */
  queries: Array<string>;
};

export function searchCollectiveProductCandidates(input: SearchCollectiveProductCandidatesInput): Promise<unknown> {
  return callMCPTool("Shopify", "search-collective-product-candidates", input);
}
