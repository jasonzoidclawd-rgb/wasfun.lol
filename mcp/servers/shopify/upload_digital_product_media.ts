// Shopify.upload-digital-product-media: Open an image picker so the merchant can add a media image to a digital product they have already created. [can change data]
import { callMCPTool } from "../../client.ts";

export type UploadDigitalProductMediaInput = {
  /** Product GID returned by create-digital-product. */
  productId: string;
  /** Product title returned by create-digital-product. */
  productTitle: string;
};

export function uploadDigitalProductMedia(input: UploadDigitalProductMediaInput): Promise<unknown> {
  return callMCPTool("Shopify", "upload-digital-product-media", input);
}
