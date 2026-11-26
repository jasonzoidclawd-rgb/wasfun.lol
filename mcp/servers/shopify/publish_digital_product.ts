// Shopify.publish-digital-product: Take a draft digital product live through Shopify Digital Products, so buyers can purchase and download it. [can change data]
import { callMCPTool } from "../../client.ts";

export type PublishDigitalProductInput = {
  /** Product GID returned by create-digital-product (e.g. */
  productId: string;
  /** Title to publish under. */
  title: string;
};

export function publishDigitalProduct(input: PublishDigitalProductInput): Promise<unknown> {
  return callMCPTool("Shopify", "publish-digital-product", input);
}
