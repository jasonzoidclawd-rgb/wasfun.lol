// Vercel.get_project_env: Retrieve a single project environment variable by ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetProjectEnvInput = {
  /** The unique ID for the environment variable to get the decrypted value. */
  id: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getProjectEnv(input: GetProjectEnvInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_project_env", input);
}
