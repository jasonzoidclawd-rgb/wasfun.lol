// Vercel.sandbox_desktop_run: Use this to run a shell command on the sandbox desktop and get its output, or to launch a GUI app the user can see. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type SandboxDesktopRunInput = {
  /** Don't wait for the command; the result names its log file. */
  background?: boolean;
  /** The bash command, such as "xfce4-terminal &" or "ls ~". */
  command: string;
  /** The desktop to act on: the `sandbox` handle (team_.../prj_.../name/id) that open_sandbox_desktop returned. */
  sandbox: string;
};

export function sandboxDesktopRun(input: SandboxDesktopRunInput): Promise<unknown> {
  return callMCPTool("Vercel", "sandbox_desktop_run", input);
}
