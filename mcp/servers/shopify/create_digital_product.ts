// Shopify.create-digital-product: Create a draft product through Shopify Digital Products. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateDigitalProductInput = {
  /** An external link to deliver instead of a file. */
  link?: {
    /** Buyer-facing name for the link. */
    name?: string;
    /** The link the buyer receives after purchase. */
    url: string;
  };
  /** Title for the new draft digital product. */
  title: string;
};

export function createDigitalProduct(input: CreateDigitalProductInput): Promise<unknown> {
  return callMCPTool("Shopify", "create-digital-product", input);
}
