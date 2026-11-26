// Shopify.graphql_schema: Discover queries, mutations, and named types in the Shopify Admin GraphQL schema. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GraphqlSchemaInput = {
  /** Exact operation field, object/input field, or enum value to inspect */
  field_name?: string;
  /** Discover query fields, mutation fields, or a named type. */
  operation?: "query" | "mutation" | "schema";
  /** Case-insensitive substring to filter query or mutation names */
  search?: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** Named type returned by discovery; required when operation is 'schema' */
  type_name?: string;
};

export function graphqlSchema(input: GraphqlSchemaInput): Promise<unknown> {
  return callMCPTool("Shopify", "graphql_schema", input);
}
