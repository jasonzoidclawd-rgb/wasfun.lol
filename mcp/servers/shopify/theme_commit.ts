// Shopify.theme_commit: Saves a theme's pending edits (what theme_bash changed) to the theme on Shopify, as one version in the theme's history. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ThemeCommitInput = {
  /** What the change does, in one short sentence, e.g. */
  description: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** The theme to work on, e.g. */
  themeId: string;
};

export function themeCommit(input: ThemeCommitInput): Promise<unknown> {
  return callMCPTool("Shopify", "theme_commit", input);
}
