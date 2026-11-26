// Shopify.find-mock-shop-catalogs: Find ready-made sample catalogs (from mock.shop) that fit the merchant's business, so they can pick one to seed their store with realistic products and colle...
import { callMCPTool } from "../../client.ts";

export type FindMockShopCatalogsInput = {
  /** How many catalogs to return. */
  limit?: number;
  /** What the merchant sells or plans to sell, in a few words (e.g. */
  query: string;
};

export function findMockShopCatalogs(input: FindMockShopCatalogsInput): Promise<unknown> {
  return callMCPTool("Shopify", "find-mock-shop-catalogs", input);
}
