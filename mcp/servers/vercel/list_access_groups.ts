// Vercel.list_access_groups: List access groups [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAccessGroupsInput = {
  /** Limit how many access group should be returned. */
  limit?: number;
  /** Number of members to include in the response. */
  membersLimit?: number;
  /** Continuation cursor to retrieve the next page of results. */
  next?: string;
  /** Filter access groups by project. */
  projectId?: string;
  /** Number of projects to include in the response. */
  projectsLimit?: number;
  /** Search for access groups by name. */
  search?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listAccessGroups(input: ListAccessGroupsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_access_groups", input);
}
