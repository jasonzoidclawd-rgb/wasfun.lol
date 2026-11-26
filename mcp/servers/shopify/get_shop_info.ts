// Shopify.get-shop-info: Retrieve basic information about the connected Shopify store including name, domain, email, plan, currency, timezone, and country.
import { callMCPTool } from "../../client.ts";

export type GetShopInfoInput = Record<string, unknown>;

export function getShopInfo(input: GetShopInfoInput): Promise<unknown> {
  return callMCPTool("Shopify", "get-shop-info", input);
}
