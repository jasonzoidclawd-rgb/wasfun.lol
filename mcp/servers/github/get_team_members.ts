// github.get_team_members: Get member usernames of a specific team in an organization.
import { callMCPTool } from "../../client.ts";

export type GetTeamMembersInput = {
  /** Organization login (owner) that contains the team. */
  org: string;
  /** Team slug */
  team_slug: string;
};

export function getTeamMembers(input: GetTeamMembersInput): Promise<unknown> {
  return callMCPTool("github", "get_team_members", input);
}
