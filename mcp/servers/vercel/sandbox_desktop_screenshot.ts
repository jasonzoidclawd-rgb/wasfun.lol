// Vercel.sandbox_desktop_screenshot: Use this to see what is on the sandbox desktop, before clicking and to check the result of an action. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SandboxDesktopScreenshotInput = {
  /** The desktop to act on: the `sandbox` handle (team_.../prj_.../name/id) that open_sandbox_desktop returned. */
  sandbox: string;
};

export function sandboxDesktopScreenshot(input: SandboxDesktopScreenshotInput): Promise<unknown> {
  return callMCPTool("Vercel", "sandbox_desktop_screenshot", input);
}
