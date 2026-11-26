// Vercel.update_rolling_release_config: Update or disable Rolling Releases for a project via requestBody (for example enabled, advancementType, and stages with targetPercentage). [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateRollingReleaseConfigInput = unknown;

export function updateRollingReleaseConfig(input: UpdateRollingReleaseConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_rolling_release_config", input);
}
