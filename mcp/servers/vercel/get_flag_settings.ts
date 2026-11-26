// Vercel.get_flag_settings: Retrieve a project's Vercel Flags settings. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetFlagSettingsInput = {
  /** The project id or name */
  projectIdOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getFlagSettings(input: GetFlagSettingsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_flag_settings", input);
}
