// Shopify.open-digital-products-install: Open a Shopify Admin install handoff for Digital Products on the authenticated store. [can change data]
import { callMCPTool } from "../../client.ts";

export type OpenDigitalProductsInstallInput = Record<string, unknown>;

export function openDigitalProductsInstall(input: OpenDigitalProductsInstallInput): Promise<unknown> {
  return callMCPTool("Shopify", "open-digital-products-install", input);
}
