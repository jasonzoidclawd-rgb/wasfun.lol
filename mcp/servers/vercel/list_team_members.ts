// Vercel.list_team_members: Get a paginated list of team members for the provided team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListTeamMembersInput = {
  /** Include team members who are eligible to be members of the specified project. */
  eligibleMembersForProjectId?: string;
  /** Exclude members who belong to the specified project. */
  excludeProject?: string;
  /** Limit how many teams should be returned */
  limit?: number;
  /** Only return members with the specified team role. */
  role?: "OWNER" | "MEMBER" | "DEVELOPER" | "SECURITY" | "BILLING" | "VIEWER" | "VIEWER_FOR_PLUS" | "CONTRIBUTOR";
  /** Search team members by their name, username, and email. */
  search?: string;
  /** Timestamp in milliseconds to only include members added since then. */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId: string;
  /** Timestamp in milliseconds to only include members added until then. */
  until?: number;
};

export function listTeamMembers(input: ListTeamMembersInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_team_members", input);
}
