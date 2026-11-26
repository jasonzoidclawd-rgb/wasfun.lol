// Vercel.list_drains: List the drains configured for the authenticated or selected team, optionally limited to a project (projectId). [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListDrainsInput = {
  includeMetadata?: boolean;
  projectId?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listDrains(input: ListDrainsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_drains", input);
}
