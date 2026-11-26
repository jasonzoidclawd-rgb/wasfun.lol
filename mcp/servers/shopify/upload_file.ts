// Shopify.upload_file: Open a file picker so the merchant can upload an image or file from their own device to the store's Files, and get back its Shopify URL. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UploadFileInput = {
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
};

export function uploadFile(input: UploadFileInput): Promise<unknown> {
  return callMCPTool("Shopify", "upload_file", input);
}
