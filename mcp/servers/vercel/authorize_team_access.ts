// Vercel.authorize_team_access: Create a single-use Vercel consent link, valid for 10 minutes, to authorize this connection's existing app permissions for a team. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type AuthorizeTeamAccessInput = {
  /** The ID or slug of the team to authorize, usually the `teamId` from the failed request. */
  teamId: string;
};

export function authorizeTeamAccess(input: AuthorizeTeamAccessInput): Promise<unknown> {
  return callMCPTool("Vercel", "authorize_team_access", input);
}
