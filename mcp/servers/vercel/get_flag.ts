// Vercel.get_flag: Retrieve one feature flag in a project by ID or slug. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetFlagInput = {
  /** The flag id or name */
  flagIdOrSlug: string;
  /** Etag to match, can be used interchangeably with the `if-match` header */
  ifMatch?: string;
  /** The project id or name */
  projectIdOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Whether to include metadata in the response */
  withMetadata?: boolean;
};

export function getFlag(input: GetFlagInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_flag", input);
}
