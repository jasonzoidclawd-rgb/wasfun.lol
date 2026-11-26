// Vercel.get_remote_cache_status: Get the Remote Caching status for the authenticated account or selected team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetRemoteCacheStatusInput = {
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getRemoteCacheStatus(input: GetRemoteCacheStatusInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_remote_cache_status", input);
}
