// Shopify.create-digital-product-from-link: Deprecated: use create-digital-product with its 'link' input instead. [can change data]
import { callMCPTool } from "../../client.ts";

export type CreateDigitalProductFromLinkInput = {
  name?: string;
  title: string;
  url: string;
};

export function createDigitalProductFromLink(input: CreateDigitalProductFromLinkInput): Promise<unknown> {
  return callMCPTool("Shopify", "create-digital-product-from-link", input);
}
