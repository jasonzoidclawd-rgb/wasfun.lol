// Supabase.search_docs: Search the Supabase documentation using GraphQL. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type SearchDocsInput = {
  /** GraphQL query string */
  graphql_query: string;
};

export function searchDocs(input: SearchDocsInput): Promise<unknown> {
  return callMCPTool("Supabase", "search_docs", input);
}
