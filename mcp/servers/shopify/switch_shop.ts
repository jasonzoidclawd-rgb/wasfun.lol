// Shopify.switch-shop: Switch to a different Shopify store. [can change data]
import { callMCPTool } from "../../client.ts";

export type SwitchShopInput = {

};

export function switchShop(input: SwitchShopInput): Promise<unknown> {
  return callMCPTool("Shopify", "switch-shop", input);
}
