// Vercel.get_named_sandbox: Get a named sandbox by name, including its current sandbox and routes. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetNamedSandboxInput = {
  /** Name for the sandbox. */
  name: string;
  /** The project ID or name (required when not using OIDC token). */
  projectId?: string;
  /** Whether to automatically resume a stopped named sandbox by creating a new instance from its snapshot. */
  resume?: boolean;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getNamedSandbox(input: GetNamedSandboxInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_named_sandbox", input);
}
