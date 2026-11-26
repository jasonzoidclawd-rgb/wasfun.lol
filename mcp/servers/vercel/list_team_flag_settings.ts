// Vercel.list_team_flag_settings: Retrieve feature flag settings for projects in a team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListTeamFlagSettingsInput = {
  /** Pagination cursor to continue from. */
  cursor?: string;
  /** Maximum number of settings to return. */
  limit?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId: string;
};

export function listTeamFlagSettings(input: ListTeamFlagSettingsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_team_flag_settings", input);
}
