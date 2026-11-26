// Shopify.graphql_mutation: Execute a GraphQL mutation against the Shopify Admin API when no dedicated built-in tool covers the request. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type GraphqlMutationInput = {
  /** GraphQL mutation string */
  query: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** GraphQL variables object */
  variables?: Record<string, unknown>;
};

export function graphqlMutation(input: GraphqlMutationInput): Promise<unknown> {
  return callMCPTool("Shopify", "graphql_mutation", input);
}
