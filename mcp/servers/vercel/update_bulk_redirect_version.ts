// Vercel.update_bulk_redirect_version: Manage a project's bulk redirect version by ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateBulkRedirectVersionInput = unknown;

export function updateBulkRedirectVersion(input: UpdateBulkRedirectVersionInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_bulk_redirect_version", input);
}
