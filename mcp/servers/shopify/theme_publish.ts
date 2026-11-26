// Shopify.theme_publish: Make one of the store's themes its live theme, the one every visitor to the online store sees. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ThemePublishInput = {
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** The theme to work on, e.g. */
  themeId: string;
  /** Set to `true` only when the user has said yes, in this conversation, to publishing this theme. */
  userConfirmed: true;
};

export function themePublish(input: ThemePublishInput): Promise<unknown> {
  return callMCPTool("Shopify", "theme_publish", input);
}
