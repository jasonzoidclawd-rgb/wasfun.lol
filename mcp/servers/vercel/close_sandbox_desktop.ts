// Vercel.close_sandbox_desktop: Use this when the user is done with a desktop and wants it gone: it permanently deletes the desktop, its files and its snapshot, and frees one of their deskt... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CloseSandboxDesktopInput = {
  /** The desktop to act on: the `sandbox` handle (team_.../prj_.../name/id) that open_sandbox_desktop returned. */
  sandbox: string;
};

export function closeSandboxDesktop(input: CloseSandboxDesktopInput): Promise<unknown> {
  return callMCPTool("Vercel", "close_sandbox_desktop", input);
}
