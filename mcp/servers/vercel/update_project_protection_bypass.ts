// Vercel.update_project_protection_bypass: Manage a project's deployment protection automation bypass secrets. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateProjectProtectionBypassInput = unknown;

export function updateProjectProtectionBypass(input: UpdateProjectProtectionBypassInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_project_protection_bypass", input);
}
