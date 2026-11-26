// Vercel.get_project_deletion_link: Get a link to the Delete Project section in the Vercel dashboard for the selected team and project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetProjectDeletionLinkInput = {
  /** The unique project identifier or the project name */
  idOrName: string;
  /** Team ID to use for this operation. */
  teamId: string;
};

export function getProjectDeletionLink(input: GetProjectDeletionLinkInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_project_deletion_link", input);
}
