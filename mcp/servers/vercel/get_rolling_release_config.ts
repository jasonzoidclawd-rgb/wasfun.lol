// Vercel.get_rolling_release_config: Get the Rolling Releases configuration for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetRollingReleaseConfigInput = {
  /** Project ID or project name (URL-encoded) */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getRollingReleaseConfig(input: GetRollingReleaseConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_rolling_release_config", input);
}
