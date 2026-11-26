// Vercel.pause_project: Pause a project by its project ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type PauseProjectInput = {
  /** The unique project identifier */
  projectId: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function pauseProject(input: PauseProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "pause_project", input);
}
