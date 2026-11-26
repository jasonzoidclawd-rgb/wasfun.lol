// Vercel.get_flags_project_disconnection_link: Get a dashboard link to disconnect a consumer from the source project’s flags across environments. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetFlagsProjectDisconnectionLinkInput = {
  /** The connected consumer project id */
  consumerProjectId: string;
  /** The project id or name */
  projectIdOrName: string;
  /** Team ID to use for this operation. */
  teamId: string;
};

export function getFlagsProjectDisconnectionLink(input: GetFlagsProjectDisconnectionLinkInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_flags_project_disconnection_link", input);
}
