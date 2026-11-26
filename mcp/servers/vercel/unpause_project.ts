// Vercel.unpause_project: Unpause a paused project by its project ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UnpauseProjectInput = unknown;

export function unpauseProject(input: UnpauseProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "unpause_project", input);
}
