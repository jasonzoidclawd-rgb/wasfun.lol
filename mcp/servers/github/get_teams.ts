// github.get_teams: Get details of the teams the user is a member of.
import { callMCPTool } from "../../client.ts";

export type GetTeamsInput = {
  /** Username to get teams for. */
  user?: string;
};

export function getTeams(input: GetTeamsInput): Promise<unknown> {
  return callMCPTool("github", "get_teams", input);
}
