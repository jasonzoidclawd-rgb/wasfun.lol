// Shopify.upload-digital-product-file: Open a file picker so the merchant can attach the downloadable file to a digital product they have already created. [can change data]
import { callMCPTool } from "../../client.ts";

export type UploadDigitalProductFileInput = {
  /** Product GID returned by create-digital-product. */
  productId: string;
  /** Product title returned by create-digital-product. */
  productTitle: string;
  /** Variant GID returned by create-digital-product. */
  variantId: string;
  /** Variant title returned by create-digital-product. */
  variantTitle: string;
};

export function uploadDigitalProductFile(input: UploadDigitalProductFileInput): Promise<unknown> {
  return callMCPTool("Shopify", "upload-digital-product-file", input);
}
