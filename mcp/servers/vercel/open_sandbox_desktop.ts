// Vercel.open_sandbox_desktop: Use this when the user wants to watch or use a Linux desktop with you, such as "open a desktop", "show me a computer", or watching a browser or GUI app run. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type OpenSandboxDesktopInput = {
  /** The project (ID or name) to put a new desktop in. */
  projectId?: string;
  /** The handle of an existing desktop to reconnect to or reopen, from an earlier result or `otherDesktops`. */
  sandbox?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId?: string;
};

export function openSandboxDesktop(input: OpenSandboxDesktopInput): Promise<unknown> {
  return callMCPTool("Vercel", "open_sandbox_desktop", input);
}
