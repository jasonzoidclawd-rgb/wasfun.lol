// Vercel.list_bulk_redirect_versions: Get the version history for a project's bulk redirects [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListBulkRedirectVersionsInput = {
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listBulkRedirectVersions(input: ListBulkRedirectVersionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_bulk_redirect_versions", input);
}
