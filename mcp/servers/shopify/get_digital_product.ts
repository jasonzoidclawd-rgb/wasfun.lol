// Shopify.get-digital-product: Show the merchant a card for a digital product: its media image, title, price, status, and what the buyer receives.
import { callMCPTool } from "../../client.ts";

export type GetDigitalProductInput = {
  /** Product GID returned by create-digital-product. */
  productId: string;
};

export function getDigitalProduct(input: GetDigitalProductInput): Promise<unknown> {
  return callMCPTool("Shopify", "get-digital-product", input);
}
