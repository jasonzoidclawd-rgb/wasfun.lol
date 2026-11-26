// Shopify.graphql_query: Execute a read-only GraphQL query against the Shopify Admin API when no dedicated built-in tool covers the request. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GraphqlQueryInput = {
  /** Pagination cursor from a previous response's endCursor */
  after?: string;
  /** Number of items to return (1-100, default 10) */
  first?: number;
  /** GraphQL query string */
  query: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** GraphQL variables object */
  variables?: Record<string, unknown>;
};

export function graphqlQuery(input: GraphqlQueryInput): Promise<unknown> {
  return callMCPTool("Shopify", "graphql_query", input);
}
