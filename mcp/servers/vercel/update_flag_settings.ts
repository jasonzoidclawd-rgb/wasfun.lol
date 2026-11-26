// Vercel.update_flag_settings: Update feature flag settings for a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateFlagSettingsInput = unknown;

export function updateFlagSettings(input: UpdateFlagSettingsInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_flag_settings", input);
}
