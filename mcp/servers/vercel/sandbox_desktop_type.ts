// Vercel.sandbox_desktop_type: Use this to type text into the focused window on the sandbox desktop, such as a terminal or a form field. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SandboxDesktopTypeInput = {
  /** The desktop to act on: the `sandbox` handle (team_.../prj_.../name/id) that open_sandbox_desktop returned. */
  sandbox: string;
  /** The text to type, as is. */
  text: string;
};

export function sandboxDesktopType(input: SandboxDesktopTypeInput): Promise<unknown> {
  return callMCPTool("Vercel", "sandbox_desktop_type", input);
}
