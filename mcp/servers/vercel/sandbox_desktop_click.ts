// Vercel.sandbox_desktop_click: Use this to click, double-click, right-click or scroll at a point on the sandbox desktop, using pixel coordinates from sandbox_desktop_screenshot. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SandboxDesktopClickInput = {
  /** The mouse button, or scroll_up/scroll_down to scroll. */
  button?: "left" | "middle" | "right" | "scroll_up" | "scroll_down";
  /** Clicks, such as 2 for a double click, or scroll steps. */
  count?: number;
  /** The desktop to act on: the `sandbox` handle (team_.../prj_.../name/id) that open_sandbox_desktop returned. */
  sandbox: string;
  /** Pixels from the left of the screenshot. */
  x: number;
  /** Pixels from the top of the screenshot. */
  y: number;
};

export function sandboxDesktopClick(input: SandboxDesktopClickInput): Promise<unknown> {
  return callMCPTool("Vercel", "sandbox_desktop_click", input);
}
