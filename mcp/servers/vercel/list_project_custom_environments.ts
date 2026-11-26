// Vercel.list_project_custom_environments: List the custom environments of a project, optionally filtered by git branch. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListProjectCustomEnvironmentsInput = {
  /** Fetch custom environments for a specific git branch */
  gitBranch?: string;
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listProjectCustomEnvironments(input: ListProjectCustomEnvironmentsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_project_custom_environments", input);
}
