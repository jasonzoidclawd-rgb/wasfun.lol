// Vercel.sandbox_desktop_key: Use this to press keys or shortcuts on the sandbox desktop, such as Return after typing a command. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SandboxDesktopKeyInput = {
  /** xdotool key names, pressed in order, such as ["Return"], ["ctrl+l"] or ["alt+F4"]. */
  keys: Array<string>;
  /** The desktop to act on: the `sandbox` handle (team_.../prj_.../name/id) that open_sandbox_desktop returned. */
  sandbox: string;
};

export function sandboxDesktopKey(input: SandboxDesktopKeyInput): Promise<unknown> {
  return callMCPTool("Vercel", "sandbox_desktop_key", input);
}
