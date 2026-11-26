// Vercel.get_project: Get a project's details by project ID or name. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetProjectInput = {
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getProject(input: GetProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_project", input);
}
