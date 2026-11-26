// Vercel.update_flag: Update an existing feature flag in a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateFlagInput = unknown;

export function updateFlag(input: UpdateFlagInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_flag", input);
}
