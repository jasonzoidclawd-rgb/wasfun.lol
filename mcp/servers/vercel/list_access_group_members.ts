// Vercel.list_access_group_members: List members of an access group [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAccessGroupMembersInput = {
  /** The ID or name of the Access Group. */
  idOrName: string;
  /** Limit how many access group members should be returned. */
  limit?: number;
  /** Continuation cursor to retrieve the next page of results. */
  next?: string;
  /** Search project members by their name, username, and email. */
  search?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listAccessGroupMembers(input: ListAccessGroupMembersInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_access_group_members", input);
}
