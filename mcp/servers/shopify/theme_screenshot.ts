// Shopify.theme_screenshot: Take a screenshot of one page of a store's theme, as a customer sees it, and return the image. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ThemeScreenshotInput = {
  /** The storefront page to capture, e.g. */
  path?: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** The theme to capture, e.g. */
  themeId: string;
  /** desktop is 1440 pixels wide. */
  viewport?: "desktop" | "mobile" | "both";
};

export function themeScreenshot(input: ThemeScreenshotInput): Promise<unknown> {
  return callMCPTool("Shopify", "theme_screenshot", input);
}
