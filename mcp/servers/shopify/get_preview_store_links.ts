// Shopify.get_preview_store_links: Get new links for a PreviewStore: one to preview its storefront, and one to save it to a Shopify account. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetPreviewStoreLinksInput = {
  /** Domain of the PreviewStore, e.g. */
  store: string;
};

export function getPreviewStoreLinks(input: GetPreviewStoreLinksInput): Promise<unknown> {
  return callMCPTool("Shopify", "get_preview_store_links", input);
}
