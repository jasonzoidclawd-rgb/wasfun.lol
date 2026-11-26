// Vercel.get_shared_env_var: Retrieve a shared environment variable by its ID, including its decrypted value when caller permissions allow it. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetSharedEnvVarInput = {
  /** The unique ID for the Shared Environment Variable to get the decrypted value. */
  id: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getSharedEnvVar(input: GetSharedEnvVarInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_shared_env_var", input);
}
