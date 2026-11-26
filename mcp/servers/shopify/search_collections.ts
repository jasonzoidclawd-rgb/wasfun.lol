// Shopify.search_collections: Search and browse collections on a Shopify store.
import { callMCPTool } from "../../client.ts";

export type SearchCollectionsInput = {
  /** Cursor for pagination. */
  after?: string;
  /** Number of collections to return (1-50, default 10) */
  first?: number;
  /** Reverse the sort order (e.g. */
  reverse?: boolean;
  /** Search query to filter collections. */
  search_query?: string;
  /** Sort key for results. */
  sort_key?: "TITLE" | "UPDATED_AT" | "ID" | "RELEVANCE";
};

export function searchCollections(input: SearchCollectionsInput): Promise<unknown> {
  return callMCPTool("Shopify", "search_collections", input);
}
