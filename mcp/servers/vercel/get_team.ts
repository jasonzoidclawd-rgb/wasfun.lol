// Vercel.get_team: Get information for the Team specified by the `teamId` parameter. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetTeamInput = {
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId: string;
};

export function getTeam(input: GetTeamInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_team", input);
}
