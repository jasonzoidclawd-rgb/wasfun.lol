// Shopify.create_store: Create a new Shopify store the user can start building right away, without signing in or creating an account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateStoreInput = {
  /** The country the user's business is in, as a two-letter ISO 3166-1 alpha-2 code in capitals, e.g. */
  country?: string;
  /** Name for the store, e.g. */
  name?: string;
};

export function createStore(input: CreateStoreInput): Promise<unknown> {
  return callMCPTool("Shopify", "create_store", input);
}
