// Shopify.search_docs_chunks: This tool will take in the user prompt, search shopify.dev, and return relevant documentation and code examples that will help answer the user's question.
import { callMCPTool } from "../../client.ts";

export type SearchDocsChunksInput = {
  /** The API name to filter search results by. */
  api_name?: string;
  /** Maximum number of results to return from the search. */
  max_num_results?: number;
  /** The search query for Shopify documentation */
  prompt: string;
};

export function searchDocsChunks(input: SearchDocsChunksInput): Promise<unknown> {
  return callMCPTool("Shopify", "search_docs_chunks", input);
}
