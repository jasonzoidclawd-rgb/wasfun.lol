// Shopify.get-new-store-previews: DEPRECATED: do not call this tool. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetNewStorePreviewsInput = {
  /** The store's visual style or brand aesthetic, as a comma-delimited keyword list (max 78 characters). */
  brandStyle: string;
  /** Optional. */
  locale?: string;
  /** What the store sells, as a comma-delimited keyword list (max 78 characters). */
  productOrService: string;
  /** Optional. */
  storeIntents?: Array<"digital_products">;
  /** Who the store is for, as a comma-delimited keyword list (max 78 characters). */
  targetAudience: string;
  /** Required attestation. */
  userUnderstandsNewStoreOnly: true;
};

export function getNewStorePreviews(input: GetNewStorePreviewsInput): Promise<unknown> {
  return callMCPTool("Shopify", "get-new-store-previews", input);
}
