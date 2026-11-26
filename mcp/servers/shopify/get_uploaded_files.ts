// Shopify.get_uploaded_files: List the files added to the store's Files since the since value upload_file returned, whether the merchant finished the upload in the upload box or in Shopif... [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetUploadedFilesInput = {
  /** The `since` value upload_file returned, unchanged. */
  since: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
};

export function getUploadedFiles(input: GetUploadedFilesInput): Promise<unknown> {
  return callMCPTool("Shopify", "get_uploaded_files", input);
}
