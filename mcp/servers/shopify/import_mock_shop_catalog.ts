// Shopify.import-mock-shop-catalog: Copy a mock.shop sample catalog's starter set — its first 2 collections and up to 8 products from each (with variants, prices, images), so at most 16 product... [can change data]
import { callMCPTool } from "../../client.ts";

export type ImportMockShopCatalogInput = {
  /** The catalog's subdomain from find-mock-shop-catalogs (e.g. */
  subdomain: string;
};

export function importMockShopCatalog(input: ImportMockShopCatalogInput): Promise<unknown> {
  return callMCPTool("Shopify", "import-mock-shop-catalog", input);
}
