// Shopify.theme_bash: Run a bash script against one of the store's themes, on Shopify's servers. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ThemeBashInput = {
  /** The bash script to run, e.g. */
  script: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** The theme to work on, e.g. */
  themeId: string;
};

export function themeBash(input: ThemeBashInput): Promise<unknown> {
  return callMCPTool("Shopify", "theme_bash", input);
}
