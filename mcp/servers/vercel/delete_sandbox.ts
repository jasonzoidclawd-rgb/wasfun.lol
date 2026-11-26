// Vercel.delete_sandbox: Use this when permanently removing a named Sandbox from a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteSandboxInput = {
  /** Required. */
  confirm: true;
  /** The sandbox name to delete. */
  name: string;
  /** The project ID that owns the named sandbox. */
  projectId?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function deleteSandbox(input: DeleteSandboxInput): Promise<unknown> {
  return callMCPTool("Vercel", "delete_sandbox", input);
}
