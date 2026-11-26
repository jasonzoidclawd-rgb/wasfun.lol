// Shopify.add-to-collection: Add one or more products to a collection in the connected Shopify store. [can change data]
import { callMCPTool } from "../../client.ts";

export type AddToCollectionInput = {
  /** The collection GID (e.g. */
  collectionId: string;
  /** The product GIDs to add to the collection (e.g. */
  productIds: Array<string>;
};

export function addToCollection(input: AddToCollectionInput): Promise<unknown> {
  return callMCPTool("Shopify", "add-to-collection", input);
}
