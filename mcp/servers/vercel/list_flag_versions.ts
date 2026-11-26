// Vercel.list_flag_versions: Lists flag versions for a given flag. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListFlagVersionsInput = {
  /** Pagination cursor */
  cursor?: string;
  /** Environment to filter by */
  environment?: string;
  flagIdOrSlug: string;
  limit?: number;
  projectIdOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Whether to include metadata */
  withMetadata?: boolean;
};

export function listFlagVersions(input: ListFlagVersionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_flag_versions", input);
}
